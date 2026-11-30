'use strict';

require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../server/database');
const { migrate } = require('../server/migrate');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set ADMIN_EMAIL to a valid email address before creating the admin.');
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set ADMIN_PASSWORD to a unique password with 12 or more characters and at most 72 UTF-8 bytes.');
  }

  await migrate(pool);
  const passwordHash = await bcrypt.hash(password, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(647372911)');
    const existing = await client.query('SELECT id FROM admins LIMIT 1');
    const setupCompleted = await client.query('SELECT id FROM admin_setup_state WHERE id = 1');
    if (existing.rowCount || setupCompleted.rowCount) {
      throw new Error('An admin account already exists; no account was changed.');
    }
    await client.query('INSERT INTO admins (email, password_hash) VALUES ($1, $2)', [email, passwordHash]);
    await client.query('INSERT INTO admin_setup_state (id) VALUES (1)');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

main()
  .then(() => {
    console.log('Admin account created. Remove ADMIN_PASSWORD from the environment now.');
  })
  .catch(async (error) => {
    console.error('Admin creation failed:', error.code || error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
