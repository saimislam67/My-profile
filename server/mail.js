'use strict';

function isValidEmailAddress(value) {
  if (typeof value !== 'string' || value.length > 254) return false;
  const at = value.lastIndexOf('@');
  if (at < 1 || at > 64) return false;
  const localPart = value.slice(0, at);
  const domain = value.slice(at + 1);
  return /^(?:[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(localPart) &&
    /^(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)(?:\.(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?))+$/i.test(domain);
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function buildSmtpOptions(env) {
  if (!env.SMTP_HOST || !env.SMTP_FROM) return null;
  if (!isValidEmailAddress(env.SMTP_FROM)) {
    throw new Error('SMTP_FROM must be a valid email address.');
  }

  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port.');
  }
  if (env.SMTP_USER && !env.SMTP_PASS) {
    throw new Error('SMTP_PASS is required when SMTP_USER is configured.');
  }

  const secure = env.SMTP_SECURE === 'true';
  return {
    host: env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
  };
}

function buildReplyEmail({ recipient, subject, message, portfolioName }) {
  const signature = portfolioName || 'Portfolio';
  return {
    to: recipient,
    subject,
    text: `${message}\n\nBest regards,\n${signature}\nPortfolio`,
    html: `<div><p style="white-space:pre-wrap">${escapeHtml(message)}</p>` +
      `<p>Best regards,<br>${escapeHtml(signature)}<br>Portfolio</p></div>`
  };
}

module.exports = { buildSmtpOptions, buildReplyEmail, isValidEmailAddress };
