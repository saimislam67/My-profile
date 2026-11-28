'use strict';

require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const { migrate } = require('../server/migrate');

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Set ADMIN_EMAIL to a valid email address before creating the admin.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Set ADMIN_PASSWORD to a unique password with at least 12 characters.');
  process.exit(1);
}

const root = path.resolve(__dirname, '..');
const databaseFile = path.resolve(root, process.env.DATABASE_FILE || 'data/portfolio.sqlite');
fs.mkdirSync(path.dirname(databaseFile), { recursive: true });
const db = new DatabaseSync(databaseFile);
migrate(db);
const existing = db.prepare('SELECT id FROM admins LIMIT 1').get();
if (existing) {
  console.error('An admin account already exists. There is no public registration or reset endpoint.');
  db.close();
  process.exit(1);
}
const hash = bcrypt.hashSync(password, 12);
db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(email, hash);
db.close();
console.log(`Admin account created for ${email}. Remove ADMIN_PASSWORD from the environment now.`);
