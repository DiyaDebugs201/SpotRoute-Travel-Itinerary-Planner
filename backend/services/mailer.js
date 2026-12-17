// Outgoing email. Credentials live in backend environment variables only.
//   MAIL_PROVIDER=smtp  -> real delivery through nodemailer (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM)
//   MAIL_PROVIDER=dev   -> nothing is sent; messages are kept in memory for tests. Refused when NODE_ENV=production.
//   unset / none        -> email features are reported as unavailable; the rest of the app keeps working.
// Message bodies contain one-time links/codes, so they are NEVER logged. Only "a message was sent to a***@x.com" is.
import nodemailer from 'nodemailer';

export const outbox = []; // dev provider only
let transport = null;

export const provider = () => {
  const p = (process.env.MAIL_PROVIDER || '').toLowerCase();
  if (p === 'dev') return process.env.NODE_ENV === 'production' ? 'none' : 'dev';
  if (p === 'smtp' && process.env.SMTP_HOST && process.env.MAIL_FROM) return 'smtp';
  return 'none';
};
export const mailConfigured = () => provider() !== 'none';

const mask = (e) => String(e).replace(/^(.).*(@.*)$/, '$1***$2');

export async function sendMail({ to, subject, text, html }) {
  const p = provider();
  if (p === 'none') return { sent: false, reason: 'not_configured' };
  if (p === 'dev') { outbox.push({ to, subject, text, html, at: new Date().toISOString() }); if (outbox.length > 200) outbox.shift(); return { sent: true, dev: true }; }
  try {
    transport ||= nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    await transport.sendMail({ from: process.env.MAIL_FROM, to, subject, text, html });
    console.log(`[mail] sent "${subject}" to ${mask(to)}`);
    return { sent: true };
  } catch (e) {
    console.warn(`[mail] could not send "${subject}" to ${mask(to)}: ${e.code || e.responseCode || 'error'}`);
    return { sent: false, reason: 'send_failed' };
  }
}

export const resetMailerForTests = () => { transport = null; outbox.length = 0; };
