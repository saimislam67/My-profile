'use strict';

function buildSmtpOptions(env) {
  if (!env.SMTP_HOST || !env.SMTP_FROM) return null;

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

module.exports = { buildSmtpOptions };
