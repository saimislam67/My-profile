'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const bcrypt = require('bcryptjs');
const { buildSmtpOptions, buildReplyEmail, isValidEmailAddress } = require('../server/mail');
const { createAdminSetupHandler } = require('../server/admin-setup');
const { migrate } = require('../server/migrate');
const { readSource, importRows } = require('../scripts/import-sqlite');
const { createStorageAdapter } = require('../server/storage-adapter');
const { test } = require('node:test');
const { detectImageFormat } = require('../server/media');
const { createCodeforcesService } = require('../server/codeforces');

const root = path.resolve(__dirname, '..');
const adminEmail = 'owner@example.test';
const adminPassword = 'This-is-a-test-password-2026';
const adminSetupToken = 'integration-test-admin-setup-token-2026';
const testDatabaseUrl = process.env.TEST_DATABASE_URL || '';
const testSupabaseUrl = process.env.TEST_SUPABASE_URL || '';
const testStorageKey = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY || '';
const testBucket = process.env.TEST_SUPABASE_STORAGE_BUCKET || '';
const integrationReady = Boolean(testDatabaseUrl && testSupabaseUrl && testStorageKey && testBucket);
const integrationSkip = integrationReady
  ? false
  : 'Set TEST_DATABASE_URL and TEST_SUPABASE_* to run provider integration tests.';

async function availablePort() {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

function setCookie(response) {
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [response.headers.get('set-cookie')];
  return cookies.filter(Boolean).map((value) => value.split(';')[0]).join('; ');
}

async function json(response) {
  return response.json();
}

async function createTestSchema() {
  const adminPool = new Pool({ connectionString: testDatabaseUrl, max: 1 });
  const schema = `portfolio_test_${crypto.randomUUID().replace(/-/g, '')}`;
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  const scopedUrl = new URL(testDatabaseUrl);
  scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  return { adminPool, schema, connectionString: scopedUrl.toString() };
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Server exited before it became ready.');
    try {
      const response = await fetch(url + '/api/public');
      if (response.ok) return;
    } catch (_error) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error('Server did not start in time.');
}

async function startIsolatedServer(context, setupToken) {
  const testSchema = await createTestSchema();
  const port = await availablePort();
  const base = `http://127.0.0.1:${port}`;
  const uploadedObjects = [];
  const storage = createClient(testSupabaseUrl, testStorageKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const env = Object.assign({}, process.env, {
    NODE_ENV: 'development',
    DATABASE_URL: testSchema.connectionString,
    SUPABASE_URL: testSupabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: testStorageKey,
    SUPABASE_STORAGE_BUCKET: testBucket,
    SESSION_SECRET: 'isolated-test-session-secret-long-enough',
    ADMIN_SETUP_TOKEN: setupToken || '',
    PORT: String(port),
    SMTP_HOST: '',
    SMTP_FROM: '',
    ADMIN_EMAIL: ''
  });
  let child;

  async function startServer() {
    child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore' });
    await waitForServer(base, child);
  }

  async function stopServer() {
    if (!child || child.exitCode !== null) return;
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
  }

  context.after(async () => {
    await stopServer();
    if (uploadedObjects.length) {
      const { error } = await storage.storage.from(testBucket).remove(uploadedObjects);
      if (error) console.error('Test Storage cleanup failed:', error.statusCode || error.name);
    }
    await testSchema.adminPool.query(`DROP SCHEMA "${testSchema.schema}" CASCADE`);
    await testSchema.adminPool.end();
  });

  await startServer();
  return {
    adminPool: testSchema.adminPool,
    base,
    schema: testSchema.schema,
    startServer,
    stopServer,
    uploadedObjects
  };
}

async function getCsrf(base, cookie) {
  const response = await fetch(base + '/api/csrf', { headers: cookie ? { Cookie: cookie } : {} });
  return { cookie: cookie || setCookie(response), token: (await json(response)).token };
}

function setupHeaders(cookie, csrf, token) {
  const headers = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf };
  if (token) headers['X-Admin-Setup-Token'] = token;
  return headers;
}

test('validates uploaded image signatures independently of file extensions', () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  assert.equal(detectImageFormat(png, 'image/png').ext, '.png');
  assert.equal(detectImageFormat(png, 'image/jpeg'), null);
});

test('Codeforces solved count uses unique accepted problems only', () => {
  const service = createCodeforcesService({ handle: 'Thorfin00', profileUrl: 'https://codeforces.com/profile/Thorfin00' });
  const submissions = [
    { verdict: 'OK', problem: { contestId: 100, index: 'A' } },
    { verdict: 'OK', problem: { contestId: 100, index: 'A' } },
    { verdict: 'WRONG_ANSWER', problem: { contestId: 100, index: 'B' } },
    { verdict: 'OK', problem: { contestId: 101, index: 'A' } }
  ];
  assert.equal(service.countSolvedProblems(submissions), 2);
  assert.equal(service.countSolvedProblems(null), null);
});

test('Codeforces profile caches successful results and derives a synchronized profile URL', async () => {
  let callCount = 0;
  const fetchImpl = async (url) => {
    callCount += 1;
    if (url.includes('/user.info')) {
      return {
        ok: true,
        json: async () => ({ status: 'OK', result: [{ handle: 'CustomHandle', rating: 1600, maxRating: 1700 }] })
      };
    }
    return {
      ok: true,
      json: async () => ({
        status: 'OK',
        result: [{ verdict: 'OK', problem: { contestId: 100, index: 'A' } }]
      })
    };
  };
  const service = createCodeforcesService({
    handle: 'CustomHandle',
    cacheTtlMs: 60000,
    fetchImpl
  });

  const first = await service.load();
  const second = await service.load();

  assert.equal(first.profileUrl, 'https://codeforces.com/profile/CustomHandle');
  assert.equal(second.profileUrl, first.profileUrl);
  assert.equal(callCount, 2);
});

test('Codeforces forced refresh bypasses cache and refreshes stale solved data', async () => {
  let callCount = 0;
  const fetchImpl = async (url) => {
    callCount += 1;
    if (url.includes('/user.info')) {
      return {
        ok: true,
        json: async () => ({ status: 'OK', result: [{ handle: 'CustomHandle', rating: 1600 }] })
      };
    }
    return {
      ok: true,
      json: async () => ({
        status: 'OK',
        result: callCount === 2
          ? [{ verdict: 'OK', problem: { contestId: 100, index: 'A' } }]
          : [{ verdict: 'OK', problem: { contestId: 100, index: 'A' } }, { verdict: 'OK', problem: { contestId: 101, index: 'B' } }]
      })
    };
  };
  const service = createCodeforcesService({
    handle: 'CustomHandle',
    cacheTtlMs: 300000,
    fetchImpl
  });

  const first = await service.load();
  const cached = await service.load();
  const refreshed = await service.load({ forceRefresh: true });

  assert.equal(first.solvedProblems, 1);
  assert.equal(cached.solvedProblems, 1);
  assert.equal(refreshed.solvedProblems, 2);
  assert.equal(callCount, 4);
});

test('Codeforces profile returns unavailable state when the API fails', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 503,
    json: async () => ({ status: 'FAILED' })
  });
  const service = createCodeforcesService({ handle: 'Thorfin00', fetchImpl });
  const result = await service.load();

  assert.equal(result.unavailable, true);
  assert.equal(result.solvedProblems, null);
  assert.equal(result.rating, null);
  assert.equal(result.profileUrl, 'https://codeforces.com/profile/Thorfin00');
});

test('Codeforces submission history uses paginated API requests', async () => {
  const requestedUrls = [];
  const firstPage = Array.from({ length: 10000 }, (_, index) => ({
    verdict: 'OK',
    creationTime: index,
    problem: { contestId: 100, index: String(index % 100) }
  }));
  const fetchImpl = async (url) => {
    requestedUrls.push(url);
    if (url.includes('/user.info')) {
      return {
        ok: true,
        json: async () => ({ status: 'OK', result: [{ handle: 'PagedHandle', rating: 1500 }] })
      };
    }
    return {
      ok: true,
      json: async () => ({
        status: 'OK',
        result: url.includes('from=10001') ? [{
          verdict: 'OK',
          creationTime: 10000,
          problem: { contestId: 101, index: 'A' }
        }] : firstPage
      })
    };
  };
  const service = createCodeforcesService({ handle: 'PagedHandle', fetchImpl });
  const result = await service.load();

  assert.equal(requestedUrls.some((url) => url.includes('count=10000')), true);
  assert.equal(requestedUrls.some((url) => url.includes('from=10001')), true);
  assert.equal(result.solvedProblems, 101);
});

test('SMTP refuses plaintext fallback and validates TLS and credentials', () => {
  const startTls = buildSmtpOptions({ SMTP_HOST: 'mail.example.test', SMTP_FROM: 'portfolio@example.test' });
  assert.equal(startTls.secure, false);
  assert.equal(startTls.requireTLS, true);

  const implicitTls = buildSmtpOptions({
    SMTP_HOST: 'mail.example.test',
    SMTP_FROM: 'portfolio@example.test',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true'
  });
  assert.equal(implicitTls.secure, true);
  assert.equal(implicitTls.requireTLS, false);
  assert.throws(() => buildSmtpOptions({
    SMTP_HOST: 'mail.example.test',
    SMTP_FROM: 'portfolio@example.test',
    SMTP_USER: 'mailer'
  }), /SMTP_PASS is required/);
  assert.throws(() => buildSmtpOptions({
    SMTP_HOST: 'mail.example.test',
    SMTP_FROM: 'Portfolio <portfolio@example.test>'
  }), /SMTP_FROM must be a valid email address/);
  assert.equal(isValidEmailAddress('visitor+reply@example.test'), true);
  assert.equal(isValidEmailAddress('visitor\r\nBcc:attacker@example.test'), false);
  assert.equal(isValidEmailAddress('invalid@example'), false);
});

test('reply email content escapes HTML while preserving the original reply text', () => {
  const email = buildReplyEmail({
    recipient: 'visitor@example.test',
    subject: 'Re: Hello',
    message: '<script>alert("x")</script>\nThanks & goodbye',
    portfolioName: 'Portfolio <Admin>'
  });
  assert.equal(email.to, 'visitor@example.test');
  assert.equal(email.subject, 'Re: Hello');
  assert.match(email.text, /<script>alert\("x"\)<\/script>\nThanks & goodbye/);
  assert.match(email.html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.match(email.html, /Portfolio &lt;Admin&gt;/);
});

test('one-time admin setup validates token and input, creates one hashed account, and starts a session', async () => {
  const statements = [];
  let adminExists = false;
  let setupExists = false;
  let hashInput;
  let session;
  const client = {
    async query(sql, values) {
      statements.push(sql);
      if (sql === 'SELECT id FROM admins LIMIT 1') return { rowCount: adminExists ? 1 : 0 };
      if (sql === 'SELECT id FROM admin_setup_state WHERE id = 1') return { rowCount: setupExists ? 1 : 0 };
      if (sql.startsWith('INSERT INTO admins')) {
        adminExists = true;
        assert.equal(values[0], adminEmail);
        assert.equal(values[1], 'bcrypt-hash');
        return { rows: [{ id: 17 }] };
      }
      if (sql.startsWith('INSERT INTO admin_setup_state')) setupExists = true;
      return { rows: [], rowCount: 0 };
    },
    release() { statements.push('RELEASE'); }
  };
  const handler = createAdminSetupHandler({
    pool: { async connect() { return client; } },
    setupToken: adminSetupToken,
    async hashPassword(password) { hashInput = password; return 'bcrypt-hash'; },
    establishSession(_req, res, admin, _next, status) {
      session = { admin, status };
      res.status(status).json({ ok: true, email: admin.email });
    }
  });
  async function invoke(token, body) {
    const result = { status: 200, body: null };
    const req = { get: () => token, body };
    const res = {
      status(status) { result.status = status; return this; },
      json(body) { result.body = body; return this; }
    };
    let forwardedError;
    await handler(req, res, (error) => { forwardedError = error; });
    assert.equal(forwardedError, undefined);
    return result;
  }

  assert.equal((await invoke('wrong-token', { email: adminEmail, password: adminPassword })).status, 403);
  assert.equal((await invoke(adminSetupToken, { email: 'not-an-email', password: adminPassword })).status, 400);
  assert.equal((await invoke(adminSetupToken, { email: adminEmail, password: 'short' })).status, 400);
  assert.equal((await invoke(adminSetupToken, { email: adminEmail, password: 'x'.repeat(73) })).status, 400);
  assert.equal(statements.length, 0, 'invalid requests must not connect to PostgreSQL');

  const created = await invoke(adminSetupToken, { email: ` ${adminEmail.toUpperCase()} `, password: adminPassword });
  assert.equal(created.status, 201);
  assert.equal(hashInput, adminPassword);
  assert.deepEqual(session, { admin: { id: 17, email: adminEmail }, status: 201 });
  assert.ok(statements.includes('BEGIN'));
  assert.ok(statements.includes('COMMIT'));

  const repeated = await invoke(adminSetupToken, { email: 'changed@example.test', password: adminPassword });
  assert.equal(repeated.status, 404);
  assert.equal(session.admin.email, adminEmail);
  assert.equal(statements.filter((sql) => sql.startsWith('INSERT INTO admins')).length, 1);
});

test('Storage adapter verifies a private bucket and wraps storage operations safely', async () => {
  const calls = [];
  const fakeClient = {
    storage: {
      async listBuckets() {
        return { data: [{ name: 'private-media', public: false }], error: null };
      },
      from(bucket) {
        assert.equal(bucket, 'private-media');
        return {
          async upload(filename, buffer, options) {
            calls.push({ operation: 'upload', filename, buffer, options });
            return { error: null };
          },
          async download(filename) {
            calls.push({ operation: 'download', filename });
            return { data: new Blob(['image-data']), error: null };
          },
          async remove(filenames) {
            calls.push({ operation: 'remove', filenames });
            return { error: null };
          }
        };
      }
    }
  };
  const storage = createStorageAdapter(fakeClient, 'private-media');
  await storage.assertPrivateBucket();
  await storage.uploadObject('image.png', Buffer.from('image-data'), 'image/png', false);
  assert.deepEqual(await storage.downloadObject('image.png'), Buffer.from('image-data'));
  await storage.removeObject('image.png');
  assert.equal(calls[0].options.upsert, false);
  assert.deepEqual(calls[2].filenames, ['image.png']);

  const publicStorage = createStorageAdapter({
    storage: { async listBuckets() { return { data: [{ name: 'private-media', public: true }], error: null }; } }
  }, 'private-media');
  await assert.rejects(publicStorage.assertPrivateBucket(), /must be private/);
});

test('SQLite importer reads source records and converts session expiries without modifying SQLite', async (context) => {
  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-source-test-'));
  const sourceFile = path.join(tempDirectory, 'source.sqlite');
  context.after(() => fs.rmSync(tempDirectory, { recursive: true, force: true }));
  const source = new DatabaseSync(sourceFile);
  source.exec(`CREATE TABLE schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  for (const migration of ['001_initial.sql', '002_admin_content_controls.sql', '003_admin_setup_state.sql']) {
    source.exec(fs.readFileSync(path.join(root, 'server', 'migrations', migration), 'utf8'));
    source.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(migration);
  }
  source.prepare('INSERT INTO admins (id, email, password_hash) VALUES (7, ?, ?)')
    .run(adminEmail, 'preserved-hash');
  source.prepare('INSERT INTO profile (id, name, academic_info) VALUES (1, ?, ?)')
    .run('Imported Profile', 'CSE');
  const expires = Date.now() + 3600000;
  source.prepare('INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)')
    .run('import-session', JSON.stringify({ adminId: 7 }), expires);
  source.prepare('INSERT INTO admin_setup_state (id) VALUES (1)').run();
  source.close();

  const readOnly = new DatabaseSync(sourceFile, { readOnly: true });
  const imported = readSource(readOnly);
  readOnly.close();
  assert.equal(imported.admins[0].password_hash, 'preserved-hash');
  assert.equal(imported.profile[0].name, 'Imported Profile');
  assert.deepEqual(imported.sessions, []);
  assert.equal(imported.schemaMigrations.length, 3);
  assert.equal(imported.adminSetupState.length, 1);

  const insertCalls = [];
  await importRows({ async query(sql, values) { insertCalls.push({ sql, values }); } }, 'admins', imported.admins);
  assert.match(insertCalls[0].sql, /^INSERT INTO "admins"/);
  assert.equal(insertCalls[0].values[2], 'preserved-hash');
});

test('PostgreSQL migrations run transactionally and skip already recorded versions', async () => {
  const applied = new Set();
  const log = [];
  const client = {
    async query(sql, values) {
      log.push(sql);
      if (sql === 'SELECT name FROM schema_migrations') {
        return { rows: [...applied].map((name) => ({ name })) };
      }
      if (sql.startsWith('INSERT INTO schema_migrations')) applied.add(values[0]);
      return { rows: [], rowCount: 0 };
    },
    release() { log.push('RELEASE'); }
  };
  const pool = { async connect() { return client; } };
  await migrate(pool);
  const firstRunMigrations = [...applied];
  assert.equal(firstRunMigrations.length, 6);
  assert.equal(log[0], 'BEGIN');
  assert.ok(log.includes('COMMIT'));
  const queryCount = log.length;
  await migrate(pool);
  assert.equal(log.filter((sql) => sql === 'BEGIN').length, 2);
  assert.equal(log.filter((sql) => sql === 'COMMIT').length, 2);
  assert.ok(log.length > queryCount);
  assert.equal(applied.size, 6);
});

test('PostgreSQL migration failures roll back and release the checked-out client', async () => {
  const statements = [];
  let released = false;
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith('CREATE TABLE admins')) {
        const error = new Error('simulated migration failure');
        error.code = '42501';
        throw error;
      }
      if (sql === 'SELECT name FROM schema_migrations') return { rows: [] };
      return { rows: [], rowCount: 0 };
    },
    release() { released = true; }
  };
  await assert.rejects(migrate({ async connect() { return client; } }), /migration 001_initial\.sql failed \(42501\)/);
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(released, true);
});

test('setup token is absent from frontend sources', () => {
  const files = ['admin/index.html', 'admin/admin.js'];
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'),
      /ADMIN_SETUP_TOKEN|X-Admin-Setup-Token|SUPABASE_SERVICE_ROLE_KEY|SESSION_SECRET/);
  }
});

test('PostgreSQL and Supabase preserve admin, session, CRUD, and private media behavior', {
  skip: integrationSkip
}, async (context) => {
  const app = await startIsolatedServer(context, adminSetupToken);
  let migrationCount = await app.adminPool.query(
    `SELECT COUNT(*)::int AS count FROM "${app.schema}".schema_migrations`
  );
  assert.equal(migrationCount.rows[0].count, 6);
  let response = await fetch(app.base + '/api/public');
  assert.equal(response.status, 200);
  let portfolio = await json(response);
  assert.equal(portfolio.profile.name, 'Saim Islam');
  assert.ok(portfolio.skills.some((group) => group.skills.includes('C++')));

  let { cookie, token: csrf } = await getCsrf(app.base);
  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf, 'incorrect-setup-token'),
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 403);
  assert.ok(!(await response.text()).includes(adminSetupToken));

  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, 'é'.repeat(csrf.length), adminSetupToken),
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 403);

  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf, adminSetupToken),
    body: JSON.stringify({ email: 'not-an-email', password: adminPassword })
  });
  assert.equal(response.status, 400);
  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf, adminSetupToken),
    body: JSON.stringify({ email: adminEmail, password: 'short' })
  });
  assert.equal(response.status, 400);

  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf, adminSetupToken),
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 201);
  const setupResult = await json(response);
  assert.deepEqual(Object.keys(setupResult).sort(), ['csrfToken', 'email', 'ok']);
  assert.ok(!JSON.stringify(setupResult).includes(adminSetupToken));
  assert.ok(!JSON.stringify(setupResult).includes(adminPassword));
  cookie = setCookie(response);
  csrf = setupResult.csrfToken;
  response = await fetch(app.base + '/api/admin/session', { headers: { Cookie: cookie } });
  assert.equal((await json(response)).authenticated, true);

  response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf, adminSetupToken),
    body: JSON.stringify({ email: 'changed@example.test', password: 'different-password-long-enough' })
  });
  assert.equal(response.status, 404, 'setup must not add another admin or alter the first');

  response = await fetch(app.base + '/api/admin/profile', {
    method: 'PUT',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      name: 'PostgreSQL Test Profile',
      introduction: 'Test introduction',
      about: 'Test profile update',
      image: '',
      email: '',
      github: '',
      linkedin: '',
      academic_info: 'Testing'
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(app.base + '/api/public')).json();
  assert.equal(portfolio.profile.name, 'PostgreSQL Test Profile');

  response = await fetch(app.base + '/api/admin/skills', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({ category: 'Test', name: 'PostgreSQL skill', icon: 'code-2', sort_order: 0 })
  });
  assert.equal(response.status, 201);
  const skillId = (await json(response)).id;

  response = await fetch(app.base + '/api/admin/education', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      institution: 'Test University',
      degree: 'Computer Science',
      date: '2026',
      detail: 'Integration test',
      current: true,
      sort_order: 0
    })
  });
  assert.equal(response.status, 201);
  const educationId = (await json(response)).id;

  response = await fetch(app.base + '/api/admin/research', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      type: 'publication',
      title: 'PostgreSQL test research',
      description: 'Integration test',
      icon: 'book-open',
      url: 'https://example.test/research',
      published: true,
      sort_order: 0
    })
  });
  assert.equal(response.status, 201);
  const researchId = (await json(response)).id;
  portfolio = await (await fetch(app.base + '/api/public')).json();
  assert.ok(portfolio.research.some((item) => item.title === 'PostgreSQL test research'));

  response = await fetch(app.base + '/api/contact', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      name: 'A Visitor',
      email: 'visitor@example.test',
      subject: 'Integration test',
      message: 'A valid visitor message for PostgreSQL storage.'
    })
  });
  assert.equal(response.status, 201);
  response = await fetch(app.base + '/api/admin/messages', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  const messageId = (await json(response))[0].id;

  response = await fetch(app.base + `/api/admin/messages/${messageId}/replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: 'Re: test', message: 'Not authorized.' })
  });
  assert.equal(response.status, 401);
  response = await fetch(app.base + `/api/admin/messages/${messageId}/replies`, {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({ subject: 'Re: test\r\nBcc: attacker@example.test', message: 'Invalid header.' })
  });
  assert.equal(response.status, 400);
  response = await fetch(app.base + `/api/admin/messages/${messageId}/replies`, {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      recipient: 'attacker@example.test',
      subject: 'Re: Integration test',
      message: 'A reply that must use the stored sender address.'
    })
  });
  assert.equal(response.status, 503, 'reply attempts fail safely when SMTP is not configured');
  assert.equal((await json(response)).status, 'failed');
  response = await fetch(app.base + `/api/admin/messages/${messageId}/replies`, {
    headers: { Cookie: cookie }
  });
  assert.equal(response.status, 200);
  const replies = await json(response);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].recipient_email, 'visitor@example.test', 'the browser cannot choose the recipient');
  assert.equal(replies[0].status, 'failed');
  response = await fetch(app.base + '/api/admin/messages', { headers: { Cookie: cookie } });
  const listedMessages = await json(response);
  assert.equal(listedMessages[0].message, 'A valid visitor message for PostgreSQL storage.');
  assert.equal(listedMessages[0].last_reply_status, 'failed');

  response = await fetch(app.base + '/api/admin/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'PostgreSQL integration project',
      description: 'Verifies public project CRUD.',
      category: 'Testing',
      technologies: ['Node.js'],
      image: '',
      github: '',
      demo: '',
      status: 'Complete',
      published: true,
      featured: true
    })
  });
  assert.equal(response.status, 201);
  const projectId = (await json(response)).id;
  response = await fetch(app.base + `/api/admin/projects/${projectId}`, {
    method: 'PUT',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({
      title: 'Updated PostgreSQL integration project',
      description: 'Verifies project updates.',
      category: 'Testing',
      technologies: ['Node.js', 'PostgreSQL'],
      image: '',
      github: '',
      demo: '',
      status: 'Complete',
      published: true,
      featured: true
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(app.base + '/api/public')).json();
  assert.equal(portfolio.projects[0].title, 'Updated PostgreSQL integration project');

  const uploadData = new FormData();
  uploadData.append('image', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0])],
    { type: 'image/png' }), 'test.png');
  response = await fetch(app.base + '/api/admin/upload', {
    method: 'POST',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
    body: uploadData
  });
  assert.equal(response.status, 201);
  const imageUrl = (await json(response)).url;
  const filename = imageUrl.split('/').pop();
  app.uploadedObjects.push(filename);
  response = await fetch(app.base + imageUrl);
  assert.equal(response.status, 404, 'unreferenced upload must remain private');
  response = await fetch(app.base + imageUrl, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200, 'admin can access private media');

  response = await fetch(app.base + '/api/admin/achievements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Storage integration certificate',
      description: 'Test image visibility.',
      icon: 'award',
      date: '2026',
      image: imageUrl,
      published: true
    })
  });
  assert.equal(response.status, 201);
  const achievementId = (await json(response)).id;
  response = await fetch(app.base + imageUrl);
  assert.equal(response.status, 200, 'published media is public through the same-origin proxy');

  await app.stopServer();
  await app.startServer();
  migrationCount = await app.adminPool.query(
    `SELECT COUNT(*)::int AS count FROM "${app.schema}".schema_migrations`
  );
  assert.equal(migrationCount.rows[0].count, 6, 'existing PostgreSQL migrations must be idempotent');
  response = await fetch(app.base + '/api/admin/session', { headers: { Cookie: cookie } });
  assert.equal((await json(response)).authenticated, true, 'PostgreSQL sessions survive a process restart');
  portfolio = await (await fetch(app.base + '/api/public')).json();
  assert.ok(portfolio.projects.some((project) => project.id === projectId));
  assert.ok(portfolio.achievements.some((item) => item.id === achievementId));

  ({ token: csrf } = await getCsrf(app.base, cookie));
  response = await fetch(app.base + `/api/admin/achievements/${achievementId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(app.base + `/api/admin/projects/${projectId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  for (const [collection, id] of [['skills', skillId], ['education', educationId], ['research', researchId]]) {
    response = await fetch(app.base + `/api/admin/${collection}/${id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
    });
    assert.equal(response.status, 200);
  }
  response = await fetch(app.base + `/api/admin/messages/${messageId}`, {
    method: 'PATCH',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({ is_read: true })
  });
  assert.equal(response.status, 200);
  response = await fetch(app.base + `/api/admin/messages/${messageId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(app.base + `/api/admin/upload/${filename}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200, 'unreferenced uploaded objects can be deleted');
  response = await fetch(app.base + imageUrl);
  assert.equal(response.status, 404);
  app.uploadedObjects.length = 0;

  response = await fetch(app.base + '/api/admin/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: '{}'
  });
  assert.equal(response.status, 200);
  response = await fetch(app.base + '/api/admin/session', { headers: { Cookie: cookie } });
  assert.equal((await json(response)).authenticated, false);
  response = await fetch(app.base + '/api/admin/projects', { headers: { Cookie: cookie } });
  assert.equal(response.status, 401);

  ({ cookie, token: csrf } = await getCsrf(app.base));
  response = await fetch(app.base + '/api/admin/login', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({ email: adminEmail, password: 'incorrect-password' })
  });
  assert.equal(response.status, 401);
  response = await fetch(app.base + '/api/admin/login', {
    method: 'POST',
    headers: setupHeaders(cookie, csrf),
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 200);
  const loginResult = await json(response);
  cookie = setCookie(response);
  response = await fetch(app.base + '/api/admin/session', { headers: { Cookie: cookie } });
  assert.equal((await json(response)).authenticated, true);
});

test('setup endpoint is unavailable when no setup token is configured', {
  skip: integrationSkip
}, async (context) => {
  const app = await startIsolatedServer(context, '');
  const response = await fetch(app.base + '/api/admin/setup', { method: 'POST' });
  assert.equal(response.status, 404, 'the setup route must not be registered without a configured token');
});

test('setup database failures roll back without exposing credentials', {
  skip: integrationSkip
}, async (context) => {
  const app = await startIsolatedServer(context, adminSetupToken);
  await app.adminPool.query(`
    CREATE FUNCTION "${app.schema}".reject_admin_setup_test() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'intentional test failure'; END;
    $$;
    CREATE TRIGGER reject_admin_setup_test BEFORE INSERT ON "${app.schema}".admins
    FOR EACH ROW EXECUTE FUNCTION "${app.schema}".reject_admin_setup_test()
  `);
  const { cookie, token } = await getCsrf(app.base);
  const response = await fetch(app.base + '/api/admin/setup', {
    method: 'POST',
    headers: setupHeaders(cookie, token, adminSetupToken),
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 500);
  const result = await json(response);
  assert.deepEqual(result, { error: 'An unexpected server error occurred.' });
  assert.ok(!JSON.stringify(result).includes(adminSetupToken));
  assert.ok(!JSON.stringify(result).includes(adminPassword));
  const counts = await app.adminPool.query(`SELECT
    (SELECT COUNT(*)::int FROM "${app.schema}".admins) AS admins,
    (SELECT COUNT(*)::int FROM "${app.schema}".admin_setup_state) AS setup_state`);
  assert.deepEqual(counts.rows[0], { admins: 0, setup_state: 0 });
});

test('setup rate limiting rejects requests after five attempts', {
  skip: integrationSkip
}, async (context) => {
  const app = await startIsolatedServer(context, adminSetupToken);
  const { cookie, token } = await getCsrf(app.base);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(app.base + '/api/admin/setup', {
      method: 'POST',
      headers: setupHeaders(cookie, token, 'incorrect-setup-token'),
      body: '{}'
    });
    assert.equal(response.status, attempt < 5 ? 403 : 429);
  }
});

test('SQLite importer preserves source data and refuses a populated PostgreSQL target', {
  skip: integrationSkip
}, async (context) => {
  const testSchema = await createTestSchema();
  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-import-test-'));
  const uploadDirectory = path.join(tempDirectory, 'uploads');
  const sourceFile = path.join(tempDirectory, 'source.sqlite');
  const filename = '00000000-0000-4000-8000-000000000001.png';
  const imageBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  fs.mkdirSync(uploadDirectory);
  fs.writeFileSync(path.join(uploadDirectory, filename), imageBytes);
  const storage = createClient(testSupabaseUrl, testStorageKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  let uploaded = false;
  const env = Object.assign({}, process.env, {
    NODE_ENV: 'development',
    DATABASE_URL: testSchema.connectionString,
    SUPABASE_URL: testSupabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: testStorageKey,
    SUPABASE_STORAGE_BUCKET: testBucket
  });
  context.after(async () => {
    if (uploaded) {
      const { error } = await storage.storage.from(testBucket).remove([filename]);
      if (error) console.error('Test Storage cleanup failed:', error.statusCode || error.name);
    }
    await testSchema.adminPool.query(`DROP SCHEMA "${testSchema.schema}" CASCADE`);
    await testSchema.adminPool.end();
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  const source = new DatabaseSync(sourceFile);
  source.exec(`CREATE TABLE schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  for (const migration of ['001_initial.sql', '002_admin_content_controls.sql', '003_admin_setup_state.sql']) {
    source.exec(fs.readFileSync(path.join(root, 'server', 'migrations', migration), 'utf8'));
    source.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(migration);
  }
  source.prepare(`INSERT INTO admins (email, password_hash) VALUES (?, ?)`)
    .run(adminEmail, await bcrypt.hash(adminPassword, 12));
  source.prepare(`INSERT INTO profile (id, name, introduction, about, academic_info)
    VALUES (1, ?, ?, ?, ?)`).run('Imported Profile', 'Intro', 'About', 'CSE');
  source.prepare(`INSERT INTO projects (title, description, category, technologies, published)
    VALUES (?, ?, ?, ?, 1)`).run('Imported Project', 'Description', 'Testing', '["Node.js"]');
  source.prepare('INSERT INTO skills (category, name) VALUES (?, ?)')
    .run('Imported Category', 'Imported Skill');
  source.prepare('INSERT INTO education (institution, degree) VALUES (?, ?)')
    .run('Imported University', 'CSE');
  source.prepare(`INSERT INTO research (title, description, type, url, published)
    VALUES (?, ?, ?, ?, 1)`).run('Imported Research', 'Description', 'publication', 'https://example.test');
  source.prepare(`INSERT INTO achievements (title, image, published)
    VALUES (?, ?, 1)`).run('Imported Achievement', `/uploads/${filename}`);
  source.prepare(`INSERT INTO contact_messages (name, email, subject, message)
    VALUES (?, ?, ?, ?)`).run('Visitor', 'visitor@example.test', 'Hello', 'Imported message');
  source.prepare('INSERT INTO media (filename, mime_type, size_bytes) VALUES (?, ?, ?)')
    .run(filename, 'image/png', imageBytes.length);
  source.prepare('INSERT INTO admin_setup_state (id) VALUES (1)').run();
  const sourceSessionExpires = Date.now() + 3600000;
  source.prepare('INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)')
    .run('old-session', JSON.stringify({ adminId: 7, cookie: { maxAge: 3600000 } }), sourceSessionExpires);
  source.close();

  async function runImporter() {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/import-sqlite.js', sourceFile, uploadDirectory], {
        cwd: root,
        env,
        stdio: 'ignore'
      });
      child.once('error', reject);
      child.once('close', (code) => resolve(code));
    });
  }

  assert.equal(await runImporter(), 0);
  uploaded = true;
  const importedProfile = await testSchema.adminPool.query(
    `SELECT name FROM "${testSchema.schema}".profile WHERE id = 1`
  );
  assert.equal(importedProfile.rows[0].name, 'Imported Profile');
  const importedAdmin = await testSchema.adminPool.query(
    `SELECT password_hash FROM "${testSchema.schema}".admins WHERE email = $1`,
    [adminEmail]
  );
  assert.equal(await bcrypt.compare(adminPassword, importedAdmin.rows[0].password_hash), true);
  const importedCounts = await testSchema.adminPool.query(`SELECT
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".projects) AS projects,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".skills) AS skills,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".education) AS education,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".research) AS research,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".achievements) AS achievements,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".contact_messages) AS messages,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".media) AS media,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}"."session") AS sessions,
    (SELECT COUNT(*)::int FROM "${testSchema.schema}".sqlite_migration_history) AS sqlite_migrations`);
  assert.deepEqual(importedCounts.rows[0], {
    projects: 1,
    skills: 1,
    education: 1,
    research: 1,
    achievements: 1,
    messages: 1,
    media: 1,
    sessions: 1,
    sqlite_migrations: 3
  });
  const importedSession = await testSchema.adminPool.query(
    `SELECT sess, (EXTRACT(EPOCH FROM expire) * 1000)::bigint AS expires
      FROM "${testSchema.schema}"."session" WHERE sid = 'old-session'`
  );
  assert.equal(JSON.parse(importedSession.rows[0].sess).adminId, 7);
  assert.equal(Number(importedSession.rows[0].expires), sourceSessionExpires);
  const storedImage = await storage.storage.from(testBucket).download(filename);
  assert.ifError(storedImage.error);
  assert.deepEqual(Buffer.from(await storedImage.data.arrayBuffer()), imageBytes);

  const readOnlySource = new DatabaseSync(sourceFile, { readOnly: true });
  assert.equal(readOnlySource.prepare('SELECT COUNT(*) AS count FROM projects').get().count, 1);
  assert.equal(readOnlySource.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 1);
  readOnlySource.close();

  assert.equal(await runImporter(), 1, 'a second import must not overwrite PostgreSQL records or objects');
  const finalCount = await testSchema.adminPool.query(
    `SELECT COUNT(*)::int AS count FROM "${testSchema.schema}".projects`
  );
  assert.equal(finalCount.rows[0].count, 1);
});
