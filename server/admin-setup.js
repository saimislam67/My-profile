'use strict';

const crypto = require('node:crypto');

function matchesSecret(submitted, expected) {
  const submittedBuffer = Buffer.from(submitted);
  const expectedBuffer = Buffer.from(expected);
  return submittedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(submittedBuffer, expectedBuffer);
}

function createAdminSetupHandler({ pool, setupToken, hashPassword, establishSession }) {
  return async function adminSetupHandler(req, res, next) {
    try {
      if (!matchesSecret(req.get('x-admin-setup-token') || '', setupToken)) {
        return res.status(403).json({ error: 'Setup authorization failed.' });
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }
      const email = typeof req.body.email === 'string' && req.body.email.length <= 254
        ? req.body.email.trim().toLowerCase()
        : '';
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 ||
          Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({ error: 'Enter a valid email and a password of at least 12 characters.' });
      }
      const passwordHash = await hashPassword(password);

      let admin;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(647372911)');
        const existingAdmin = await client.query('SELECT id FROM admins LIMIT 1');
        const setupCompleted = await client.query('SELECT id FROM admin_setup_state WHERE id = 1');
        if (existingAdmin.rowCount || setupCompleted.rowCount) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Setup is unavailable.' });
        }
        const result = await client.query(
          'INSERT INTO admins (email, password_hash) VALUES ($1, $2) RETURNING id',
          [email, passwordHash]
        );
        await client.query('INSERT INTO admin_setup_state (id) VALUES (1)');
        await client.query('COMMIT');
        admin = { id: result.rows[0].id, email };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      establishSession(req, res, admin, next, 201);
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { createAdminSetupHandler };
