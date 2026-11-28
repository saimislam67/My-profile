'use strict';

const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { once } = require('node:events');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const adminEmail = 'owner@example.test';
const adminPassword = 'This-is-a-test-password-2026';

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

async function waitForServer(url, child) {
  const deadline = Date.now() + 15000;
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

test('single-admin portfolio API persists content and protects private actions', async (context) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-integration-'));
  const database = path.join(tempDir, 'portfolio.sqlite');
  const port = await availablePort();
  const base = `http://127.0.0.1:${port}`;
  const env = Object.assign({}, process.env, {
    NODE_ENV: 'development',
    DATABASE_FILE: database,
    UPLOAD_DIR: path.join(tempDir, 'uploads'),
    SESSION_SECRET: 'integration-test-secret-that-is-long-enough',
    PORT: String(port),
    ADMIN_EMAIL: adminEmail,
    ADMIN_PASSWORD: adminPassword,
    SMTP_HOST: '',
    SMTP_FROM: '',
    ADMIN_NOTIFICATION_EMAIL: ''
  });
  let server;

  async function startServer() {
    server = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore' });
    await waitForServer(base, server);
  }

  async function stopServer() {
    if (!server || server.exitCode !== null) return;
    server.kill('SIGTERM');
    await Promise.race([once(server, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
  }

  context.after(async () => {
    await stopServer();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  execFileSync(process.execPath, ['scripts/create-admin.js'], { cwd: root, env, stdio: 'pipe' });
  await startServer();

  let response = await fetch(base + '/api/public');
  assert.equal(response.status, 200);
  let portfolio = await json(response);
  assert.equal(portfolio.projects.length, 0);
  assert.equal(portfolio.profile.name, 'Saim Islam');
  assert.ok(portfolio.skills.some((group) => group.skills.includes('C++')));

  response = await fetch(base + '/admin', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/admin/login');
  response = await fetch(base + '/admin/login');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Sign in/);
  response = await fetch(base + '/api/admin/projects');
  assert.equal(response.status, 401);
  assert.equal((await fetch(base + '/server/migrations/001_initial.sql')).status, 404);
  assert.equal((await fetch(base + '/data/portfolio.sqlite')).status, 404);

  response = await fetch(base + '/api/csrf');
  let cookie = setCookie(response);
  let csrf = (await json(response)).token;
  response = await fetch(base + '/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: adminEmail, password: 'wrong-password' })
  });
  assert.equal(response.status, 401);

  response = await fetch(base + '/api/csrf', { headers: { Cookie: cookie } });
  csrf = (await json(response)).token;
  response = await fetch(base + '/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  assert.equal(response.status, 200);
  cookie = setCookie(response);
  csrf = (await json(response)).csrfToken;
  response = await fetch(base + '/admin', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  response = await fetch(base + '/admin/login', { headers: { Cookie: cookie }, redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/admin');

  response = await fetch(base + '/api/admin/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      name: 'Updated Test Name',
      introduction: 'Updated profile introduction.',
      about: 'Updated profile biography.',
      academic_info: 'CUET · CSE · First Year',
      email: '',
      github: '',
      linkedin: '',
      image: ''
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.equal(portfolio.profile.name, 'Updated Test Name');

  response = await fetch(base + '/api/admin/skills', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ category: 'Test category', name: 'Test skill', icon: 'code-2', sort_order: 0 })
  });
  assert.equal(response.status, 201);
  const skillId = (await json(response)).id;
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.ok(portfolio.skills.some((group) => group.skills.includes('Test skill')));

  response = await fetch(base + '/api/admin/education', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      institution: 'Test University',
      degree: 'Computer Science',
      date: '2026',
      detail: 'Test entry',
      current: false,
      sort_order: 1
    })
  });
  assert.equal(response.status, 201);
  const educationId = (await json(response)).id;

  response = await fetch(base + '/api/admin/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      type: 'publication',
      title: 'Test publication',
      description: 'An unpublished test publication.',
      icon: 'book-open',
      url: 'https://example.test/publication',
      published: false,
      sort_order: 0
    })
  });
  assert.equal(response.status, 201);
  const researchId = (await json(response)).id;
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.ok(!portfolio.research.some((entry) => entry.title === 'Test publication'));

  response = await fetch(base + `/api/admin/research/${researchId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      type: 'publication',
      title: 'Published test publication',
      description: 'Now published.',
      icon: 'book-open',
      url: 'https://example.test/publication',
      published: true,
      sort_order: 0
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.ok(portfolio.research.some((entry) => entry.title === 'Published test publication'));

  response = await fetch(base + '/api/admin/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Test portfolio project',
      description: 'A project used to verify persisted publishing behavior.',
      category: 'Web Development',
      technologies: ['HTML', 'JavaScript'],
      github: 'https://github.com/example/project',
      demo: '',
      image: '',
      status: 'Completed',
      published: false,
      featured: true
    })
  });
  assert.equal(response.status, 201);
  const projectId = (await json(response)).id;
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.equal(portfolio.projects.length, 0, 'draft project must stay private');

  response = await fetch(base + `/api/admin/projects/${projectId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Published test project',
      description: 'Publicly visible after publication.',
      category: 'Web Development',
      technologies: ['JavaScript'],
      github: 'https://github.com/example/project',
      demo: '',
      image: '',
      status: 'Completed',
      published: true,
      featured: false
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.equal(portfolio.projects[0].title, 'Published test project');

  response = await fetch(base + '/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ name: 'invalid' })
  });
  assert.equal(response.status, 400);

  response = await fetch(base + '/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ name: 'A Visitor', email: 'visitor@example.test', subject: 'Hello', message: 'A valid visitor message to test storage.' })
  });
  assert.equal(response.status, 201);
  assert.equal((await json(response)).emailSent, false);

  response = await fetch(base + '/api/admin/messages', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  let messages = await json(response);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].message, 'A valid visitor message to test storage.');
  const messageId = messages[0].id;

  const uploadData = new FormData();
  uploadData.append('image', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0])], { type: 'image/png' }), 'screen.png');
  response = await fetch(base + '/api/admin/upload', {
    method: 'POST',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
    body: uploadData
  });
  assert.equal(response.status, 201);
  const imageUrl = (await json(response)).url;
  assert.match(imageUrl, /^\/uploads\/[a-f0-9-]+\.png$/);
  response = await fetch(base + imageUrl);
  assert.equal(response.status, 404, 'unpublished and unreferenced uploads must not be public');
  response = await fetch(base + imageUrl, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200, 'the admin can access uploaded media');

  response = await fetch(base + '/api/admin/achievements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Test certificate',
      description: 'Certificate visibility test.',
      icon: 'award',
      date: '2026',
      image: imageUrl,
      published: false
    })
  });
  assert.equal(response.status, 201);
  const achievementId = (await json(response)).id;
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.ok(!portfolio.achievements.some((item) => item.title === 'Test certificate'));

  response = await fetch(base + `/api/admin/achievements/${achievementId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Published test certificate',
      description: 'Certificate visibility test.',
      icon: 'award',
      date: '2026',
      image: imageUrl,
      published: true
    })
  });
  assert.equal(response.status, 200);
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.ok(portfolio.achievements.some((item) => item.title === 'Published test certificate'));
  response = await fetch(base + imageUrl);
  assert.equal(response.status, 200, 'published certificate media is visible publicly');

  await stopServer();
  await startServer();
  portfolio = await (await fetch(base + '/api/public')).json();
  assert.equal(portfolio.projects[0].title, 'Published test project', 'content must persist across server restarts');
  assert.equal(portfolio.profile.name, 'Updated Test Name');

  response = await fetch(base + '/api/csrf', { headers: { Cookie: cookie } });
  csrf = (await json(response)).token;
  response = await fetch(base + `/api/admin/messages/${messageId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ is_read: true })
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/admin/education/${educationId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/admin/research/${researchId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/admin/achievements/${achievementId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/admin/projects/${projectId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/admin/skills/${skillId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(response.status, 200);
  response = await fetch(base + '/api/admin/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: '{}'
  });
  assert.equal(response.status, 200);
  response = await fetch(base + '/api/admin/messages', { headers: { Cookie: cookie } });
  assert.equal(response.status, 401);
  response = await fetch(base + '/admin', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/admin/login');
});
