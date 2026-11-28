'use strict';

require('dotenv').config();
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const multer = require('multer');
const nodemailer = require('nodemailer');
const { rateLimit } = require('express-rate-limit');
const { migrate } = require('./server/migrate');

const ROOT = __dirname;
const DATA_DIR = path.resolve(ROOT, process.env.DATABASE_FILE
  ? path.dirname(process.env.DATABASE_FILE)
  : 'data');
const DATABASE_FILE = path.resolve(ROOT, process.env.DATABASE_FILE || 'data/portfolio.sqlite');
const UPLOAD_DIR = path.resolve(ROOT, process.env.UPLOAD_DIR || 'uploads');
const isProduction = process.env.NODE_ENV === 'production';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(DATABASE_FILE);
db.exec('PRAGMA journal_mode = WAL');
migrate(db);

function seed() {
  db.exec('BEGIN');
  try {
    if (!db.prepare('SELECT id FROM profile WHERE id = 1').get()) {
      db.prepare(`INSERT INTO profile (id, name, introduction, about, academic_info)
        VALUES (1, ?, ?, ?, ?)`).run(
        'Saim Islam',
        'First-year Computer Science and Engineering student at CUET.',
        'I am learning programming and exploring web development, software engineering, and research.',
        'Computer Science and Engineering · First Year · Chittagong University of Engineering and Technology'
      );
    }
    if (db.prepare('SELECT COUNT(*) AS count FROM skills').get().count === 0) {
      const addSkill = db.prepare('INSERT INTO skills (category, name, icon, sort_order) VALUES (?, ?, ?, ?)');
      [
        ['Programming Languages', 'C', 'code-2'],
        ['Programming Languages', 'C++', 'code-2'],
        ['Programming Languages', 'JavaScript', 'code-2'],
        ['Development Interests', 'Web Development', 'monitor'],
        ['Development Interests', 'Software Engineering', 'layers'],
        ['Development Interests', 'Research', 'flask-conical']
      ].forEach((item, index) => addSkill.run(item[0], item[1], item[2], index));
    }
    if (db.prepare('SELECT COUNT(*) AS count FROM education').get().count === 0) {
      db.prepare(`INSERT INTO education (institution, degree, date, detail, current)
        VALUES (?, ?, ?, ?, 1)`).run(
        'Chittagong University of Engineering and Technology (CUET)',
        'Computer Science and Engineering',
        'First Year',
        'Chittagong, Bangladesh'
      );
    }
    if (db.prepare('SELECT COUNT(*) AS count FROM research').get().count === 0) {
      const addResearch = db.prepare('INSERT INTO research (title, description, icon) VALUES (?, ?, ?)');
      addResearch.run('Web Development', 'Exploring web technologies and building for the open web.', 'globe');
      addResearch.run('Software Engineering', 'Learning how to design, build, and maintain reliable software.', 'layers');
      addResearch.run('Research', 'Developing an interest in research in computer science.', 'flask-conical');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
seed();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', isProduction ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://unpkg.com', 'https://cdnjs.cloudflare.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use(express.json({ limit: '30kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

const sessionSecret = process.env.SESSION_SECRET || (isProduction ? '' : crypto.randomBytes(48).toString('hex'));
if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}
class SQLiteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const row = db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?').get(sid);
      if (!row) return callback(null, null);
      if (row.expires <= Date.now()) {
        db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        return callback(null, null);
      }
      callback(null, JSON.parse(row.sess));
    } catch (error) { callback(error); }
  }

  set(sid, value, callback) {
    try {
      const maxAge = value.cookie && value.cookie.maxAge ? value.cookie.maxAge : 8 * 60 * 60 * 1000;
      const expires = value.cookie && value.cookie.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + maxAge;
      db.prepare(`INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`)
        .run(sid, JSON.stringify(value), expires);
      if (callback) callback(null);
    } catch (error) { if (callback) callback(error); }
  }

  destroy(sid, callback) {
    try {
      db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      if (callback) callback(null);
    } catch (error) { if (callback) callback(error); }
  }

  touch(sid, value, callback) {
    try {
      const maxAge = value.cookie && value.cookie.maxAge ? value.cookie.maxAge : 8 * 60 * 60 * 1000;
      const expires = value.cookie && value.cookie.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + maxAge;
      db.prepare('UPDATE sessions SET expires = ?, sess = ? WHERE sid = ?')
        .run(expires, JSON.stringify(value), sid);
      if (callback) callback(null);
    } catch (error) { if (callback) callback(error); }
  }
}

app.use(session({
  name: 'portfolio.sid',
  secret: sessionSecret,
  store: new SQLiteSessionStore(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' }
});
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many messages were submitted. Please try again later.' }
});

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLength);
}

function validImageReference(value) {
  return /^\/uploads\/[a-f0-9-]+\.(jpg|png|webp|gif)$/i.test(value) || validPublicUrl(value);
}

function requireAdmin(req, res, next) {
  if (!req.session.adminId) return res.status(401).json({ error: 'Authentication required.' });
  next();
}

function requireCsrf(req, res, next) {
  const submitted = req.get('x-csrf-token') || '';
  const stored = req.session.csrfToken || '';
  if (!submitted || !stored || submitted.length !== stored.length ||
      !crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(stored))) {
    return res.status(403).json({ error: 'Request verification failed. Refresh and try again.' });
  }
  next();
}

app.get('/api/csrf', (req, res) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.json({ token: req.session.csrfToken });
});

app.get('/api/public', (req, res) => {
  const profile = db.prepare(`SELECT name, introduction, about, image, email, github, linkedin, academic_info
    FROM profile WHERE id = 1`).get();
  const projects = db.prepare(`SELECT id, title, description, image, technologies, category, github, demo, status
    FROM projects WHERE published = 1 ORDER BY featured DESC, updated_at DESC`).all()
    .map((project) => ({ ...project, technologies: JSON.parse(project.technologies) }));
  const skillRows = db.prepare('SELECT category, name, icon FROM skills ORDER BY sort_order, category, name').all();
  const groupedSkills = new Map();
  skillRows.forEach((skill) => {
    if (!groupedSkills.has(skill.category)) groupedSkills.set(skill.category, { category: skill.category, icon: skill.icon, skills: [] });
    groupedSkills.get(skill.category).skills.push(skill.name);
  });
  res.json({
    profile,
    projects,
    skills: Array.from(groupedSkills.values()),
    education: db.prepare('SELECT institution, degree, date, detail, current FROM education ORDER BY sort_order, id').all(),
    research: db.prepare(`SELECT title, description, icon, type, url
      FROM research WHERE published = 1 ORDER BY sort_order, id`).all(),
    achievements: db.prepare(`SELECT title, description, icon, date, image
      FROM achievements WHERE published = 1 ORDER BY id DESC`).all()
  });
});

const transporter = process.env.SMTP_HOST && process.env.SMTP_FROM
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
  })
  : null;

app.post('/api/contact', contactLimiter, requireCsrf, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'A JSON contact form is required.' });
    }
    if (cleanText(req.body.website, 200)) return res.status(200).json({ ok: true });
    const raw = {
      name: req.body.name,
      email: req.body.email,
      subject: req.body.subject,
      message: req.body.message
    };
    const limits = { name: 100, email: 254, subject: 160, message: 5000 };
    for (const [field, value] of Object.entries(raw)) {
      if (typeof value !== 'string' || value.length > limits[field]) {
        return res.status(400).json({ error: `Invalid ${field} value.` });
      }
    }
    if (/[\r\n]/.test(raw.name) || /[\r\n]/.test(raw.subject)) {
      return res.status(400).json({ error: 'Name and subject must each fit on one line.' });
    }
    const name = cleanText(raw.name, limits.name);
    const email = cleanText(raw.email, limits.email).toLowerCase();
    const subject = cleanText(raw.subject, limits.subject);
    const message = cleanText(raw.message, limits.message);
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        subject.length < 3 || message.length < 10) {
      return res.status(400).json({ error: 'Please provide a valid name, email, subject, and message.' });
    }
    const result = db.prepare(`INSERT INTO contact_messages (name, email, subject, message)
      VALUES (?, ?, ?, ?)`).run(name, email, subject, message);
    let emailSent = false;
    if (transporter && process.env.ADMIN_EMAIL) {
      try {
        await transporter.sendMail({
          from: process.env.SMTP_FROM,
          to: process.env.ADMIN_EMAIL,
          replyTo: email,
          subject: `Portfolio message: ${subject}`,
          text: `From: ${name} <${email}>\n\n${message}`
        });
        emailSent = true;
      } catch (error) {
        console.error('Contact notification email failed:', error.message);
      }
    }
    res.status(201).json({ ok: true, id: result.lastInsertRowid, emailSent });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/login', loginLimiter, requireCsrf, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const email = cleanText(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const admin = db.prepare('SELECT id, email, password_hash FROM admins WHERE email = ?').get(email);
    const valid = admin && await bcrypt.compare(password, admin.password_hash);
    if (!valid) return res.status(401).json({ error: 'Email or password is incorrect.' });
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.adminId = admin.id;
      req.session.adminEmail = admin.email;
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.json({ ok: true, email: admin.email, csrfToken: req.session.csrfToken });
      });
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/logout', requireAdmin, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('portfolio.sid', { httpOnly: true, secure: isProduction, sameSite: 'strict' });
    res.json({ ok: true });
  });
});

app.get('/api/admin/session', (req, res) => {
  res.json({ authenticated: Boolean(req.session.adminId), email: req.session.adminEmail || '' });
});

app.get('/api/admin/overview', requireAdmin, (req, res) => {
  res.json({
    projects: db.prepare('SELECT COUNT(*) AS count FROM projects').get().count,
    published: db.prepare('SELECT COUNT(*) AS count FROM projects WHERE published = 1').get().count,
    unreadMessages: db.prepare('SELECT COUNT(*) AS count FROM contact_messages WHERE is_read = 0').get().count,
    totalMessages: db.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count
  });
});

const collectionConfig = {
  projects: {
    table: 'projects',
    fields: ['title', 'description', 'image', 'technologies', 'category', 'github', 'demo', 'status', 'published', 'featured'],
    required: ['title', 'description', 'category']
  },
  skills: { table: 'skills', fields: ['category', 'name', 'icon', 'sort_order'], required: ['category', 'name'] },
  education: { table: 'education', fields: ['institution', 'degree', 'date', 'detail', 'current', 'sort_order'], required: ['institution', 'degree'] },
  research: {
    table: 'research',
    fields: ['title', 'description', 'icon', 'type', 'url', 'published', 'sort_order'],
    required: ['title']
  },
  achievements: {
    table: 'achievements',
    fields: ['title', 'description', 'icon', 'date', 'image', 'published'],
    required: ['title']
  }
};

function normalizeRecord(collection, body) {
  const config = collectionConfig[collection];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const record = {};
  for (const field of config.fields) {
    if (field === 'technologies') {
      const technologies = body[field] === undefined ? [] : body[field];
      if (!Array.isArray(technologies) || technologies.length > 30 ||
          technologies.some((item) => typeof item !== 'string' || item.length > 50)) return null;
      record[field] = JSON.stringify(technologies.map((item) => cleanText(item, 50)).filter(Boolean));
    } else if (['published', 'featured', 'current'].includes(field)) {
      const value = body[field] === undefined ? false : body[field];
      if (![true, false, 1, 0, 'true', 'false'].includes(value)) return null;
      record[field] = value === true || value === 1 || value === 'true' ? 1 : 0;
    } else if (field === 'sort_order') {
      const value = Number(body[field] || 0);
      if (!Number.isInteger(value) || value < 0 || value > 10000) return null;
      record[field] = value;
    } else {
      const max = field === 'description' || field === 'about' ? 5000 : 500;
      const value = body[field] === undefined || body[field] === null ? '' : body[field];
      if (typeof value !== 'string' || value.length > max) return null;
      record[field] = cleanText(value, max);
    }
  }
  if (config.required.some((field) => !record[field] || (field === 'technologies' && record[field] === '[]'))) return null;
  if (collection === 'projects') {
    for (const field of ['github', 'demo']) if (record[field] && !validPublicUrl(record[field])) return null;
    if (record.image && !validImageReference(record.image)) return null;
  }
  if (collection === 'research') {
    if (!record.type) record.type = 'interest';
    if (!['interest', 'project', 'publication'].includes(record.type)) return null;
    if (record.url && !validPublicUrl(record.url)) return null;
  }
  if (collection === 'achievements' && record.image && !validImageReference(record.image)) return null;
  return record;
}

function validPublicUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_error) {
    return false;
  }
}

app.get('/api/admin/:collection', requireAdmin, (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return next();
  const rows = db.prepare(`SELECT * FROM ${config.table} ORDER BY id DESC`).all()
    .map((row) => {
      if (row.technologies) row.technologies = JSON.parse(row.technologies);
      return row;
    });
  res.json(rows);
});

app.post('/api/admin/:collection', requireAdmin, requireCsrf, (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return next();
  const record = normalizeRecord(req.params.collection, req.body);
  if (!record) return res.status(400).json({ error: 'Please check the required fields and values.' });
  try {
    const columns = Object.keys(record);
    const result = db.prepare(`INSERT INTO ${config.table} (${columns.join(', ')})
      VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(record));
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That entry already exists.' });
    next(error);
  }
});

app.put('/api/admin/:collection/:id', requireAdmin, requireCsrf, (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return res.status(404).json({ error: 'Collection not found.' });
  const id = Number(req.params.id);
  const record = normalizeRecord(req.params.collection, req.body);
  if (!Number.isInteger(id) || id < 1 || !record) return res.status(400).json({ error: 'Please check the entry and values.' });
  try {
    const assignments = Object.keys(record).map((field) => `${field} = ?`);
    const result = db.prepare(`UPDATE ${config.table} SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`).run(...Object.values(record), id);
    if (!result.changes) return res.status(404).json({ error: 'Entry not found.' });
    res.json({ ok: true });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That entry already exists.' });
    next(error);
  }
});

app.delete('/api/admin/:collection/:id', requireAdmin, requireCsrf, (req, res) => {
  const config = collectionConfig[req.params.collection];
  const id = Number(req.params.id);
  if (!config) return res.status(404).json({ error: 'Collection not found.' });
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid entry.' });
  const result = db.prepare(`DELETE FROM ${config.table} WHERE id = ?`).run(id);
  if (!result.changes) return res.status(404).json({ error: 'Entry not found.' });
  res.json({ ok: true });
});

app.get('/api/admin/profile', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM profile WHERE id = 1').get());
});

app.put('/api/admin/profile', requireAdmin, requireCsrf, (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'A profile object is required.' });
  }
  const fields = ['name', 'introduction', 'about', 'image', 'email', 'github', 'linkedin', 'academic_info'];
  const record = {};
  for (const field of fields) {
    const value = req.body[field] === undefined || req.body[field] === null ? '' : req.body[field];
    const maxLength = field === 'about' ? 5000 : 1000;
    if (typeof value !== 'string' || value.length > maxLength) {
      return res.status(400).json({ error: `Invalid ${field} value.` });
    }
    record[field] = cleanText(value, maxLength);
  }
  if (!record.name) return res.status(400).json({ error: 'Name is required.' });
  for (const field of ['github', 'linkedin']) {
    if (record[field] && !validPublicUrl(record[field])) return res.status(400).json({ error: `Invalid ${field} URL.` });
  }
  if (record.image && !validImageReference(record.image)) return res.status(400).json({ error: 'Invalid image URL.' });
  if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) {
    return res.status(400).json({ error: 'Please enter a valid public email address.' });
  }
  db.prepare(`UPDATE profile SET ${fields.map((field) => `${field} = ?`).join(', ')},
    updated_at = CURRENT_TIMESTAMP WHERE id = 1`).run(...fields.map((field) => record[field]));
  res.json({ ok: true });
});

app.get('/api/admin/messages', requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT id, name, email, subject, message, is_read, created_at
    FROM contact_messages ORDER BY created_at DESC`).all());
});

app.patch('/api/admin/messages/:id', requireAdmin, requireCsrf, (req, res) => {
  const id = Number(req.params.id);
  if (!req.body || typeof req.body !== 'object' || !Number.isInteger(id) || id < 1 ||
      ![true, false].includes(req.body.is_read)) {
    return res.status(400).json({ error: 'Invalid message update.' });
  }
  const result = db.prepare('UPDATE contact_messages SET is_read = ? WHERE id = ?').run(req.body.is_read ? 1 : 0, id);
  if (!result.changes) return res.status(404).json({ error: 'Message not found.' });
  res.json({ ok: true });
});

app.delete('/api/admin/messages/:id', requireAdmin, requireCsrf, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid message.' });
  const result = db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
  if (!result.changes) return res.status(404).json({ error: 'Message not found.' });
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) {
      return callback(new Error('Upload a JPG, PNG, WebP, or GIF image.'));
    }
    callback(null, true);
  }
});

app.post('/api/admin/upload', requireAdmin, requireCsrf, upload.single('image'), (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose an image to upload.' });
    const signatures = [
      { type: 'image/jpeg', ext: '.jpg', match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
      { type: 'image/png', ext: '.png', match: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
      { type: 'image/webp', ext: '.webp', match: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
      { type: 'image/gif', ext: '.gif', match: (b) => b.toString('ascii', 0, 3) === 'GIF' }
    ];
    const format = signatures.find((item) => item.type === req.file.mimetype && item.match(req.file.buffer));
    if (!format) return res.status(400).json({ error: 'The uploaded file is not a valid supported image.' });
    const filename = `${crypto.randomUUID()}${format.ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer, { flag: 'wx' });
    db.prepare('INSERT INTO media (filename, mime_type, size_bytes) VALUES (?, ?, ?)')
      .run(filename, format.type, req.file.size);
    res.status(201).json({ url: `/uploads/${filename}` });
  } catch (error) {
    next(error);
  }
});

app.get('/uploads/:filename', (req, res, next) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(filename)) {
    return res.status(404).end();
  }
  const media = db.prepare('SELECT mime_type FROM media WHERE filename = ?').get(filename);
  if (!media) return res.status(404).end();

  const publicUrl = `/uploads/${filename}`;
  const publicReference = db.prepare(`SELECT
    EXISTS (SELECT 1 FROM profile WHERE image = ?) OR
    EXISTS (SELECT 1 FROM projects WHERE image = ? AND published = 1) OR
    EXISTS (SELECT 1 FROM achievements WHERE image = ? AND published = 1) AS is_public`)
    .get(publicUrl, publicUrl, publicUrl).is_public;
  if (!publicReference && !req.session.adminId) return res.status(404).end();

  res.type(media.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', publicReference ? 'public, max-age=86400' : 'private, no-store');
  res.sendFile(path.join(UPLOAD_DIR, filename), (error) => {
    if (error) next(error);
  });
});
for (const directory of ['css', 'js', 'assets']) {
  app.use(`/${directory}`, express.static(path.join(ROOT, directory), { dotfiles: 'deny', index: false }));
}
app.get('/', (_req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/index.html', (_req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/admin/login', (req, res) => {
  if (req.session.adminId) return res.redirect('/admin');
  res.sendFile(path.join(ROOT, 'admin', 'index.html'));
});
app.get('/admin', (req, res) => {
  if (!req.session.adminId) return res.redirect('/admin/login');
  res.sendFile(path.join(ROOT, 'admin', 'index.html'));
});
app.get('/admin/', (req, res) => res.redirect('/admin'));
app.get('/admin/admin.css', (_req, res) => res.sendFile(path.join(ROOT, 'admin', 'admin.css')));
app.get('/admin/admin.js', (_req, res) => res.sendFile(path.join(ROOT, 'admin', 'admin.js')));

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Image must be 5 MB or smaller.' });
  }
  if (error.message && error.message.startsWith('Upload a ')) {
    return res.status(400).json({ error: error.message });
  }
  console.error('Request failed:', error);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => {
  console.log(`Portfolio available at http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
