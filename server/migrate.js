'use strict';

const fs = require('node:fs');
const path = require('node:path');

function migrate(db) {
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const migrationDir = path.join(__dirname, 'migrations');
  const migrations = fs.readdirSync(migrationDir)
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  const applied = db.prepare('SELECT name FROM schema_migrations WHERE name = ?');
  const record = db.prepare('INSERT INTO schema_migrations (name) VALUES (?)');

  for (const name of migrations) {
    if (applied.get(name)) continue;
    db.exec('BEGIN');
    try {
      db.exec(fs.readFileSync(path.join(migrationDir, name), 'utf8'));
      record.run(name);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Database migration ${name} failed: ${error.message}`, { cause: error });
    }
  }
}

module.exports = { migrate };
