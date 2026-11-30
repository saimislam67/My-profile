
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool, types } = require('pg');

const connectionString = process.env.DATABASE_URL || '';

if (!connectionString) {
  throw new Error('DATABASE_URL must be configured for PostgreSQL.');
}

let parsedUrl;

try {
  parsedUrl = new URL(connectionString);
} catch (_error) {
  throw new Error('DATABASE_URL must be a valid PostgreSQL connection string.');
}

if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
  throw new Error('DATABASE_URL must use PostgreSQL.');
}

if (
  process.env.NODE_ENV === 'production' &&
  !['require', 'verify-ca', 'verify-full'].includes(
    parsedUrl.searchParams.get('sslmode')
  )
) {
  throw new Error('Production DATABASE_URL must require TLS.');
}

const caCertificate = fs.readFileSync(
  path.join(__dirname, '..', 'certs', 'prod-ca-2021.crt'),
  'utf8'
);

// Keep SSL configuration in the Pool options.
const poolUrl = new URL(connectionString);
poolUrl.searchParams.delete('sslmode');

types.setTypeParser(1114, (value) => value.replace('T', ' '));

const pool = new Pool({
  connectionString: poolUrl.toString(),
  ssl: {
    ca: caCertificate,
    rejectUnauthorized: true
  },
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

pool.on('error', (error) => {
  console.error(
    'Unexpected idle PostgreSQL connection error:',
    error.code || error.name
  );
});

module.exports = pool;
