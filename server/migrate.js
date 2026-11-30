'use strict';

const fs = require('node:fs');
const path = require('node:path');

async function migrate(pool) {
  const migrationDir = path.join(__dirname, 'postgres-migrations');
  const migrations = fs.readdirSync(migrationDir)
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(647372910)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const applied = await client.query('SELECT name FROM schema_migrations');
    const appliedNames = new Set(applied.rows.map((row) => row.name));

    for (const name of migrations) {
      if (appliedNames.has(name)) continue;
      try {
        await client.query(fs.readFileSync(path.join(migrationDir, name), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      } catch (error) {
        throw new Error(`PostgreSQL migration ${name} failed (${error.code || error.name}).`, { cause: error });
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { migrate };
