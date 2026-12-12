'use strict';

require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { detectImageFormat } = require('../server/media');

const root = path.resolve(__dirname, '..');
const sourceFile = process.argv[2] ? path.resolve(process.argv[2]) : '';
const uploadDirectory = path.resolve(process.argv[3] || path.join(root, 'uploads'));

const tableDefinitions = {
  admins: {
    fields: ['id', 'email', 'password_hash', 'created_at', 'updated_at']
  },
  profile: {
    fields: ['id', 'name', 'introduction', 'about', 'image', 'email', 'github', 'linkedin', 'academic_info', 'updated_at']
  },
  projects: {
    fields: ['id', 'title', 'description', 'image', 'technologies', 'category', 'github', 'demo', 'status', 'published', 'featured', 'created_at', 'updated_at']
  },
  skills: {
    fields: ['id', 'category', 'name', 'icon', 'sort_order', 'created_at', 'updated_at']
  },
  education: {
    fields: ['id', 'institution', 'degree', 'date', 'detail', 'current', 'sort_order', 'created_at', 'updated_at']
  },
  research: {
    fields: ['id', 'title', 'description', 'icon', 'type', 'url', 'published', 'sort_order', 'created_at', 'updated_at'],
    defaults: { type: 'interest', url: '', published: 1 }
  },
  achievements: {
    fields: ['id', 'title', 'description', 'icon', 'date', 'image', 'published', 'created_at', 'updated_at'],
    defaults: { image: '', published: 1 }
  },
  media: {
    fields: ['id', 'filename', 'mime_type', 'size_bytes', 'uploaded_at']
  }
};

const sourceTables = new Set([
  ...Object.keys(tableDefinitions),
  'contact_messages',
  'admin_setup_state',
  'schema_migrations',
  'sessions'
]);
const targetTables = [...Object.keys(tableDefinitions), 'admin_setup_state', 'session', 'sqlite_migration_history'];
const sequenceTables = ['admins', 'projects', 'skills', 'education', 'research', 'achievements', 'media'];

function assertSourceFile() {
  if (!sourceFile || !fs.existsSync(sourceFile)) {
    throw new Error('Usage: node scripts/import-sqlite.js <source.sqlite> [source-uploads-directory]');
  }
}

function readSource(database) {
  const tables = new Set(database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((row) => row.name));
  const required = [...Object.keys(tableDefinitions), 'schema_migrations', 'sessions'];
  const missing = required.filter((name) => !tables.has(name));
  if (missing.length) throw new Error(`SQLite source is missing required tables: ${missing.join(', ')}.`);
  const unexpected = [...tables].filter((name) => !name.startsWith('sqlite_') && !sourceTables.has(name));
  if (unexpected.length) throw new Error(`SQLite source contains unsupported tables: ${unexpected.join(', ')}.`);

  const data = {};
  for (const [table, definition] of Object.entries(tableDefinitions)) {
    const availableColumns = new Set(database.prepare(`PRAGMA table_info("${table}")`).all().map((row) => row.name));
    const rows = database.prepare(`SELECT * FROM "${table}"`).all();
    data[table] = rows.map((row) => {
      const imported = {};
      for (const field of definition.fields) {
        imported[field] = availableColumns.has(field) ? row[field] : definition.defaults && definition.defaults[field];
      }
      return imported;
    });
  }

  data.adminSetupState = tables.has('admin_setup_state')
    ? database.prepare('SELECT id, completed_at FROM admin_setup_state WHERE id = 1').all()
    : [];
  data.sessions = database.prepare('SELECT sid, sess, expires FROM sessions').all().map((row) => {
    const expires = Number(row.expires);
    const expire = new Date(expires);
    if (typeof row.sid !== 'string' || !row.sid ||
        typeof row.sess !== 'string' || !Number.isSafeInteger(expires) ||
        !Number.isFinite(expire.getTime())) {
      throw new Error('SQLite source contains an invalid session record.');
    }
    try {
      JSON.parse(row.sess);
    } catch (_error) {
      throw new Error('SQLite source contains an invalid session record.');
    }
    const formattedExpiry = expire.toISOString().replace('T', ' ').replace('Z', '');
    return { sid: row.sid, sess: row.sess, expire: formattedExpiry };
  });
  data.schemaMigrations = database.prepare('SELECT name, applied_at FROM schema_migrations').all();
  return data;
}

function readMediaFiles(mediaRows) {
  return mediaRows.map((media) => {
    if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(media.filename)) {
      throw new Error('SQLite media contains an invalid filename.');
    }
    const filename = path.resolve(uploadDirectory, media.filename);
    if (path.dirname(filename) !== uploadDirectory) throw new Error('SQLite media path is outside the upload directory.');
    const buffer = fs.readFileSync(filename);
    const format = detectImageFormat(buffer, media.mime_type);
    if (!format || format.ext !== path.extname(media.filename).toLowerCase() ||
        buffer.length !== Number(media.size_bytes)) {
      throw new Error(`SQLite media file does not match its stored metadata: ${media.filename}.`);
    }
    return { ...media, buffer };
  });
}

async function assertEmptyTarget(client) {
  for (const table of targetTables) {
    const result = await client.query(`SELECT COUNT(*)::int AS count FROM "${table}"`);
    if (result.rows[0].count > 0) {
      throw new Error(`PostgreSQL target table ${table} is not empty; import stopped without changing database rows.`);
    }
  }
}

async function importRows(client, table, rows) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const placeholders = columns.map((_column, index) => `$${index + 1}`);
  const quotedColumns = columns.map((column) => `"${column}"`);
  const sql = `INSERT INTO "${table}" (${quotedColumns.join(', ')}) VALUES (${placeholders.join(', ')})`;
  for (const row of rows) {
    await client.query(sql, columns.map((column) => row[column]));
  }
}

async function run() {
  assertSourceFile();
  const pool = require('../server/database');
  const { migrate } = require('../server/migrate');
  const { assertPrivateBucket, uploadObject, removeObject } = require('../server/storage');
  let source;
let uploadedObjects = 0;
const uploadedFilenames = [];
let databaseCommitted = false;
  try {
    source = new DatabaseSync(sourceFile, { readOnly: true });
    source.exec('PRAGMA query_only = ON');
    const data = readSource(source);
    const files = readMediaFiles(data.media);

    await assertPrivateBucket();
    await migrate(pool);
    const lockClient = await pool.connect();
    try {
      await assertEmptyTarget(lockClient);
    } finally {
      lockClient.release();
    }

    for (const file of files) {
  await uploadObject(file.filename, file.buffer, file.mime_type, false);
  uploadedFilenames.push(file.filename);
  uploadedObjects += 1;
}

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(647372912)');
      await client.query(`LOCK TABLE ${targetTables.map((table) => `"${table}"`).join(', ')} IN EXCLUSIVE MODE`);
      await assertEmptyTarget(client);
      for (const table of Object.keys(tableDefinitions)) {
        await importRows(client, table, data[table]);
      }
      await importRows(client, 'session', data.sessions);
      await importRows(client, 'sqlite_migration_history', data.schemaMigrations);
      if (data.adminSetupState.length) {
        await importRows(client, 'admin_setup_state', data.adminSetupState);
      } else if (data.admins.length) {
        await client.query('INSERT INTO admin_setup_state (id) VALUES (1)');
      }
      for (const table of sequenceTables) {
        await client.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'),
          COALESCE((SELECT MAX(id) FROM ${table}), 1),
          EXISTS (SELECT 1 FROM ${table}))`);
      }
      await client.query('COMMIT');
      databaseCommitted = true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const report = [
      ...Object.entries(tableDefinitions).map(([table, _definition]) => `${table}: ${data[table].length}`),
      `sessions: ${data.sessions.length}`,
      `admin_setup_state: ${data.adminSetupState.length || (data.admins.length ? 1 : 0)}`,
      `sqlite_migration_history: ${data.schemaMigrations.length}`,
      `images: ${uploadedObjects}`
    ];
    console.log(`SQLite import complete.\n${report.join('\n')}`);
  } finally {
  if (!databaseCommitted) {
    for (const filename of uploadedFilenames) {
      try {
        await removeObject(filename);
      } catch (cleanupError) {
        console.error(
          'Failed to clean up uploaded image:',
          cleanupError.code || cleanupError.name
        );
      }
    }
  }

  if (source) source.close();
  await pool.end();
}
}

if (require.main === module) {
  run().catch((error) => {
    console.error('SQLite import failed:', error.code || error.message);
    process.exitCode = 1;
  });
}

module.exports = { assertEmptyTarget, importRows, readMediaFiles, readSource, run, tableDefinitions };
