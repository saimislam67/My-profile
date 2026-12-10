'use strict';

require('dotenv').config();
const crypto = require('node:crypto');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const PgSessionStore = require('connect-pg-simple')(session);
const helmet = require('helmet');
const multer = require('multer');
const nodemailer = require('nodemailer');
const { rateLimit } = require('express-rate-limit');
const { migrate } = require('./server/migrate');
const pool = require('./server/database');
const { assertPrivateBucket, downloadObject, removeObject, uploadObject } = require('./server/storage');
const { detectImageFormat } = require('./server/media');
const { buildSmtpOptions, buildReplyEmail, isValidEmailAddress } = require('./server/mail');
const { createAdminSetupHandler } = require('./server/admin-setup');
const { createCodeforcesService } = require('./server/codeforces');

const ROOT = __dirname;
const isProduction = process.env.NODE_ENV === 'production';

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(647372913)');
    const profile = await client.query('SELECT id FROM profile WHERE id = 1');
    if (!profile.rowCount) {
      await client.query(`INSERT INTO profile (id, name, introduction, about, academic_info)
        VALUES (1, $1, $2, $3, $4)`, [
        'Saim Islam',
        'First-year Computer Science and Engineering student at CUET.',
        'I am learning programming and exploring web development, software engineering, and research.',
        'Computer Science and Engineering · First Year · Chittagong University of Engineering and Technology'
      ]);
    }
    const skillCount = await client.query('SELECT COUNT(*)::int AS count FROM skills');
    if (skillCount.rows[0].count === 0) {
      const skills = [
        ['Programming Languages', 'C', 'code-2'],
        ['Programming Languages', 'C++', 'code-2'],
        ['Programming Languages', 'JavaScript', 'code-2'],
        ['Development Interests', 'Web Development', 'monitor'],
        ['Development Interests', 'Software Engineering', 'layers'],
        ['Development Interests', 'Research', 'flask-conical']
      ];
      for (const [index, item] of skills.entries()) {
        await client.query('INSERT INTO skills (category, name, icon, sort_order) VALUES ($1, $2, $3, $4)',
          [item[0], item[1], item[2], index]);
      }
    }
    const educationCount = await client.query('SELECT COUNT(*)::int AS count FROM education');
    if (educationCount.rows[0].count === 0) {
      await client.query(`INSERT INTO education (institution, degree, date, detail, current)
        VALUES ($1, $2, $3, $4, 1)`, [
        'Chittagong University of Engineering and Technology (CUET)',
        'Computer Science and Engineering',
        'First Year',
        'Chittagong, Bangladesh'
      ]);
    }
    const researchCount = await client.query('SELECT COUNT(*)::int AS count FROM research');
    if (researchCount.rows[0].count === 0) {
      await client.query('INSERT INTO research (title, description, icon) VALUES ($1, $2, $3)',
        ['Web Development', 'Exploring web technologies and building for the open web.', 'globe']);
      await client.query('INSERT INTO research (title, description, icon) VALUES ($1, $2, $3)',
        ['Software Engineering', 'Learning how to design, build, and maintain reliable software.', 'layers']);
      await client.query('INSERT INTO research (title, description, icon) VALUES ($1, $2, $3)',
        ['Research', 'Developing an interest in research in computer science.', 'flask-conical']);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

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
const adminSetupToken = process.env.ADMIN_SETUP_TOKEN || '';
if (adminSetupToken && adminSetupToken.length < 32) {
  throw new Error('ADMIN_SETUP_TOKEN must contain at least 32 characters.');
}

app.use(session({
  name: 'portfolio.sid',
  secret: sessionSecret,
  store: new PgSessionStore({ pool, tableName: 'session' }),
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
const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many setup attempts. Please try again later.' }
});
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many messages were submitted. Please try again later.' }
});
const replyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many reply attempts. Please try again later.' }
});
const codeforcesLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Codeforces data is temporarily unavailable. Please try again later.' }
});

const codeforcesService = createCodeforcesService();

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
  const submittedBuffer = Buffer.from(submitted);
  const storedBuffer = Buffer.from(stored);
  if (!submitted || !stored || submittedBuffer.length !== storedBuffer.length ||
      !crypto.timingSafeEqual(submittedBuffer, storedBuffer)) {
    return res.status(403).json({ error: 'Request verification failed. Refresh and try again.' });
  }
  next();
}

app.get('/api/csrf', (req, res) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.json({ token: req.session.csrfToken });
});

app.get('/api/public', async (_req, res, next) => {
  try {
    const [profileResult, projectResult, skillResult, educationResult, researchResult, achievementResult] =
      await Promise.all([
        pool.query(`SELECT name, introduction, about, image, email, github, linkedin, academic_info
          FROM profile WHERE id = 1`),
        pool.query(`SELECT id, title, description, image, technologies, category, github, demo, status
          FROM projects WHERE published = 1 ORDER BY featured DESC, updated_at DESC`),
        pool.query('SELECT category, name, icon FROM skills ORDER BY sort_order, category, name'),
        pool.query('SELECT institution, degree, date, detail, current FROM education ORDER BY sort_order, id'),
        pool.query(`SELECT title, description, icon, type, url
          FROM research WHERE published = 1 ORDER BY sort_order, id`),
        pool.query(`SELECT title, description, icon, date, image
          FROM achievements WHERE published = 1 ORDER BY id DESC`)
      ]);
    const groupedSkills = new Map();
    skillResult.rows.forEach((skill) => {
      if (!groupedSkills.has(skill.category)) groupedSkills.set(skill.category, { category: skill.category, icon: skill.icon, skills: [] });
      groupedSkills.get(skill.category).skills.push(skill.name);
    });
    res.json({
      profile: profileResult.rows[0] || null,
      projects: projectResult.rows.map((project) => ({ ...project, technologies: JSON.parse(project.technologies) })),
      skills: Array.from(groupedSkills.values()),
      education: educationResult.rows,
      research: researchResult.rows,
      achievements: achievementResult.rows
    });
  } catch (error) {
    next(error);
  }
});

const smtpOptions = buildSmtpOptions(process.env);
const transporter = smtpOptions ? nodemailer.createTransport(smtpOptions) : null;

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
    const result = await pool.query(`INSERT INTO contact_messages (name, email, subject, message)
      VALUES ($1, $2, $3, $4) RETURNING id`, [name, email, subject, message]);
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
        console.error('Contact notification email failed:', error.code || error.name);
      }
    }
    res.status(201).json({ ok: true, id: result.rows[0].id, emailSent });
  } catch (error) {
    next(error);
  }
});

function establishAdminSession(req, res, admin, next, statusCode) {
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.adminId = admin.id;
    req.session.adminEmail = admin.email;
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      res.status(statusCode).json({ ok: true, email: admin.email, csrfToken: req.session.csrfToken });
    });
  });
}

if (adminSetupToken) {
  app.post('/api/admin/setup', setupLimiter, requireCsrf, createAdminSetupHandler({
    pool,
    setupToken: adminSetupToken,
    hashPassword: (password) => bcrypt.hash(password, 12),
    establishSession: establishAdminSession
  }));
}

app.post('/api/admin/login', loginLimiter, requireCsrf, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const email = cleanText(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const result = await pool.query(
      'SELECT id, email, password_hash FROM admins WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    );
    const admin = result.rows[0];
    const valid = admin && await bcrypt.compare(password, admin.password_hash);
    if (!valid) return res.status(401).json({ error: 'Email or password is incorrect.' });
    establishAdminSession(req, res, admin, next, 200);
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

app.get('/api/admin/overview', requireAdmin, async (_req, res, next) => {
  try {
    const [projects, published, unreadMessages, totalMessages] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM projects'),
      pool.query('SELECT COUNT(*)::int AS count FROM projects WHERE published = 1'),
      pool.query('SELECT COUNT(*)::int AS count FROM contact_messages WHERE is_read = 0'),
      pool.query('SELECT COUNT(*)::int AS count FROM contact_messages')
    ]);
    res.json({
      projects: projects.rows[0].count,
      published: published.rows[0].count,
      unreadMessages: unreadMessages.rows[0].count,
      totalMessages: totalMessages.rows[0].count
    });
  } catch (error) {
    next(error);
  }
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

app.get('/api/admin/:collection', requireAdmin, async (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return next();
  try {
    const result = await pool.query(`SELECT * FROM ${config.table} ORDER BY id DESC`);
    const rows = result.rows.map((row) => {
      if (row.technologies) row.technologies = JSON.parse(row.technologies);
      return row;
    });
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/:collection', requireAdmin, requireCsrf, async (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return next();
  const record = normalizeRecord(req.params.collection, req.body);
  if (!record) return res.status(400).json({ error: 'Please check the required fields and values.' });
  try {
    const columns = Object.keys(record);
    const values = Object.values(record);
    const placeholders = values.map((_value, index) => `$${index + 1}`);
    const result = await pool.query(`INSERT INTO ${config.table} (${columns.join(', ')})
      VALUES (${placeholders.join(', ')}) RETURNING id`, values);
    res.status(201).json({ id: result.rows[0].id });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'That entry already exists.' });
    next(error);
  }
});

app.put('/api/admin/:collection/:id', requireAdmin, requireCsrf, async (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  if (!config) return res.status(404).json({ error: 'Collection not found.' });
  const id = Number(req.params.id);
  const record = normalizeRecord(req.params.collection, req.body);
  if (!Number.isInteger(id) || id < 1 || !record) return res.status(400).json({ error: 'Please check the entry and values.' });
  try {
    const fields = Object.keys(record);
    const assignments = fields.map((field, index) => `${field} = $${index + 1}`);
    const result = await pool.query(`UPDATE ${config.table} SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${fields.length + 1}`, [...Object.values(record), id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Entry not found.' });
    res.json({ ok: true });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'That entry already exists.' });
    next(error);
  }
});

app.delete('/api/admin/:collection/:id', requireAdmin, requireCsrf, async (req, res, next) => {
  const config = collectionConfig[req.params.collection];
  const id = Number(req.params.id);
  if (!config) {
    if (req.params.collection === 'messages') return next();
    return res.status(404).json({ error: 'Collection not found.' });
  }
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid entry.' });
  try {
    const result = await pool.query(`DELETE FROM ${config.table} WHERE id = $1`, [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Entry not found.' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/codeforces', codeforcesLimiter, async (_req, res, next) => {
  try {
    const forceRefresh = _req.query.refresh === '1';
    const data = await codeforcesService.load({ forceRefresh });
    res.set('Cache-Control', forceRefresh ? 'no-store' : 'public, max-age=300');
    res.json(data);
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/profile', requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM profile WHERE id = 1');
    res.json(result.rows[0] || null);
  } catch (error) {
    next(error);
  }
});

app.put('/api/admin/profile', requireAdmin, requireCsrf, async (req, res, next) => {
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
  try {
    await pool.query(`UPDATE profile SET ${fields.map((field, index) => `${field} = $${index + 1}`).join(', ')},
      updated_at = CURRENT_TIMESTAMP WHERE id = 1`, fields.map((field) => record[field]));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/messages', requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query(`SELECT message.id, message.name, message.email, message.subject,
      message.message, message.is_read, message.created_at,
      (SELECT reply.status FROM contact_message_replies AS reply
        WHERE reply.message_id = message.id ORDER BY reply.created_at DESC, reply.id DESC LIMIT 1) AS last_reply_status
      FROM contact_messages AS message ORDER BY message.created_at DESC`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/messages/:id/replies', requireAdmin, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid message.' });
  try {
    const message = await pool.query('SELECT id FROM contact_messages WHERE id = $1', [id]);
    if (!message.rowCount) return res.status(404).json({ error: 'Message not found.' });
    const result = await pool.query(`SELECT id, recipient_email, subject, message, status, created_at, sent_at
      FROM contact_message_replies WHERE message_id = $1 ORDER BY created_at DESC, id DESC`, [id]);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/messages/:id/replies', replyLimiter, requireAdmin, requireCsrf, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || !req.body || typeof req.body !== 'object' ||
      Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Invalid reply request.' });
  }
  const rawSubject = req.body.subject;
  const rawMessage = req.body.message;
  if (typeof rawSubject !== 'string' || rawSubject.length > 160 || /[\r\n]/.test(rawSubject) ||
      typeof rawMessage !== 'string' || rawMessage.length > 5000) {
    return res.status(400).json({ error: 'Enter a valid subject and reply message.' });
  }
  const subject = cleanText(rawSubject, 160);
  const message = cleanText(rawMessage, 5000);
  if (!subject || !message) {
    return res.status(400).json({ error: 'Subject and reply message are required.' });
  }

  try {
    const original = await pool.query(
      'SELECT id, email FROM contact_messages WHERE id = $1',
      [id]
    );
    if (!original.rowCount) return res.status(404).json({ error: 'Message not found.' });
    const recipient = cleanText(original.rows[0].email, 254).toLowerCase();
    if (!isValidEmailAddress(recipient)) {
      return res.status(400).json({ error: 'This message does not have a valid reply address.' });
    }

    const reply = await pool.query(`INSERT INTO contact_message_replies
      (message_id, admin_id, recipient_email, subject, message, status)
      VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING id`,
    [id, req.session.adminId, recipient, subject, message]);
    const replyId = reply.rows[0].id;

    if (!transporter) {
      await pool.query("UPDATE contact_message_replies SET status = 'failed' WHERE id = $1", [replyId]);
      return res.status(503).json({ error: 'Email delivery is not configured.', replyId, status: 'failed' });
    }

    try {
      const profile = await pool.query('SELECT name FROM profile WHERE id = 1');
      const email = buildReplyEmail({
        recipient,
        subject,
        message,
        portfolioName: profile.rows[0] && profile.rows[0].name
      });
      await transporter.sendMail({ from: process.env.SMTP_FROM, ...email });
    } catch (error) {
      await pool.query("UPDATE contact_message_replies SET status = 'failed' WHERE id = $1", [replyId]);
      console.error('Admin reply email failed:', error.code || error.name);
      return res.status(502).json({
        error: 'Email delivery failed. Your reply was saved in history; the original message is unchanged.',
        replyId,
        status: 'failed'
      });
    }

    await pool.query(`UPDATE contact_message_replies
      SET status = 'sent', sent_at = CURRENT_TIMESTAMP WHERE id = $1`, [replyId]);
    res.json({ ok: true, replyId, status: 'sent' });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/admin/messages/:id', requireAdmin, requireCsrf, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!req.body || typeof req.body !== 'object' || !Number.isInteger(id) || id < 1 ||
      ![true, false].includes(req.body.is_read)) {
    return res.status(400).json({ error: 'Invalid message update.' });
  }
  try {
    const result = await pool.query('UPDATE contact_messages SET is_read = $1 WHERE id = $2', [req.body.is_read ? 1 : 0, id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Message not found.' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/admin/messages/:id', requireAdmin, requireCsrf, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid message.' });
  try {
    const result = await pool.query('DELETE FROM contact_messages WHERE id = $1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Message not found.' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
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

app.post('/api/admin/upload', requireAdmin, requireCsrf, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose an image to upload.' });
    const format = detectImageFormat(req.file.buffer, req.file.mimetype);
    if (!format) return res.status(400).json({ error: 'The uploaded file is not a valid supported image.' });
    const filename = `${crypto.randomUUID()}${format.ext}`;
    await uploadObject(filename, req.file.buffer, format.type, false);
    try {
      await pool.query('INSERT INTO media (filename, mime_type, size_bytes) VALUES ($1, $2, $3)',
        [filename, format.type, req.file.size]);
    } catch (error) {
      await removeObject(filename);
      throw error;
    }
    res.status(201).json({ url: `/uploads/${filename}` });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/admin/upload/:filename', requireAdmin, requireCsrf, async (req, res, next) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(filename)) {
    return res.status(404).json({ error: 'Image not found.' });
  }
  let client;
  let removed = false;
  let originalBytes;
  let contentType;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('LOCK TABLE profile, projects, achievements IN SHARE MODE');
    const media = await client.query('SELECT mime_type FROM media WHERE filename = $1 FOR UPDATE', [filename]);
    if (!media.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Image not found.' });
    }
    contentType = media.rows[0].mime_type;
    const imageUrl = `/uploads/${filename}`;
    const references = await client.query(`SELECT
      EXISTS (SELECT 1 FROM profile WHERE image = $1) OR
      EXISTS (SELECT 1 FROM projects WHERE image = $1) OR
      EXISTS (SELECT 1 FROM achievements WHERE image = $1) AS is_referenced`, [imageUrl]);
    if (references.rows[0].is_referenced) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Remove this image from portfolio content before deleting it.' });
    }
    originalBytes = await downloadObject(filename);
    await removeObject(filename);
    removed = true;
    await client.query('DELETE FROM media WHERE filename = $1', [filename]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (_rollbackError) {
        // The original storage or database error is the actionable failure.
      }
    }
    if (removed) {
      try {
        await uploadObject(filename, originalBytes, contentType, false);
      } catch (restoreError) {
        console.error('Failed to restore media after database failure:', restoreError.code || restoreError.name);
      }
    }
    next(error);
  } finally {
    if (client) client.release();
  }
});

app.get('/uploads/:filename', async (req, res, next) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(filename)) {
    return res.status(404).end();
  }
  try {
    const mediaResult = await pool.query('SELECT mime_type FROM media WHERE filename = $1', [filename]);
    if (!mediaResult.rowCount) return res.status(404).end();

    const publicUrl = `/uploads/${filename}`;
    const referenceResult = await pool.query(`SELECT
      EXISTS (SELECT 1 FROM profile WHERE image = $1) OR
      EXISTS (SELECT 1 FROM projects WHERE image = $1 AND published = 1) OR
      EXISTS (SELECT 1 FROM achievements WHERE image = $1 AND published = 1) AS is_public`,
    [publicUrl]);
    const publicReference = referenceResult.rows[0].is_public;
    if (!publicReference && !req.session.adminId) return res.status(404).end();

    const data = await downloadObject(filename);
    res.type(mediaResult.rows[0].mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.send(data);
  } catch (error) {
    if (error.code === 'SUPABASE_STORAGE_ERROR' && error.statusCode === 404) return res.status(404).end();
    next(error);
  }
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
  console.error('Request failed:', error.code || error.name);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

const port = Number(process.env.PORT || 3000);
let server;

async function start() {
  try {
    await assertPrivateBucket();
    await migrate(pool);
    await seed();
    server = app.listen(port, () => {
      console.log(`Portfolio is listening on port ${port}.`);
    });
  } catch (error) {
    console.error('Application startup failed:', error.code || error.name);
    await pool.end();
    process.exitCode = 1;
  }
}

function shutdown() {
  if (!server) {
    pool.end().then(() => process.exit(0), () => process.exit(1));
    return;
  }
  server.close(() => {
    pool.end().then(() => process.exit(0), () => process.exit(1));
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

void start();
