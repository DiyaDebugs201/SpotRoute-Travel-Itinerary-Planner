// The actual wording of the account emails. Plain, short, no tracking, no remote images.
import { sendMail } from './mailer.js';

const APP = 'SpotRoute';
export const clientUrl = () => (process.env.CLIENT_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wrap = (title, bodyHtml) => `<div style="font-family:system-ui,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1f2a24"><h2 style="margin:0 0 12px">${esc(title)}</h2>${bodyHtml}<p style="color:#667;font-size:12px;margin-top:28px">${APP}. If you did not expect this email you can ignore it.</p></div>`;

export const sendVerification = (user, token) => {
  const link = `${clientUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({ to: user.email, subject: `Verify your ${APP} email`,
    text: `Hi ${user.name},\n\nConfirm your email to unlock trip generation, publishing and reviews:\n${link}\n\nThe link works once and expires in 24 hours.\n`,
    html: wrap('Confirm your email', `<p>Hi ${esc(user.name)},</p><p>Confirm your email to unlock trip generation, publishing and reviews.</p><p><a href="${esc(link)}">Confirm my email</a></p><p>The link works once and expires in 24 hours.</p>`) });
};
export const sendReset = (user, token) => {
  const link = `${clientUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  return sendMail({ to: user.email, subject: `Reset your ${APP} password`,
    text: `Hi ${user.name},\n\nChoose a new password:\n${link}\n\nThe link works once and expires in 30 minutes. If you did not ask for this, ignore this email; your password has not changed.\n`,
    html: wrap('Reset your password', `<p>Hi ${esc(user.name)},</p><p><a href="${esc(link)}">Choose a new password</a></p><p>The link works once and expires in 30 minutes. If you did not ask for this, ignore this email: your password has not changed.</p>`) });
};
export const sendCode = (user, code) => sendMail({ to: user.email, subject: `Your ${APP} sign-in code`,
  text: `Your ${APP} code is ${code}. It expires in 10 minutes. If you did not try to sign in, change your password.\n`,
  html: wrap('Your sign-in code', `<p style="font-size:28px;letter-spacing:6px;font-weight:700">${esc(code)}</p><p>It expires in 10 minutes. If you did not try to sign in, change your password.</p>`) });
export const sendNewSignIn = (user, { when, where }) => sendMail({ to: user.email, subject: `New sign-in to ${APP}`,
  text: `Hi ${user.name},\n\nWe noticed a sign-in from a device or network we have not seen before (${where}) at ${when}.\nIf this was you, nothing to do. If not, reset your password now: ${clientUrl()}/forgot-password\n`,
  html: wrap('New sign-in', `<p>Hi ${esc(user.name)},</p><p>We noticed a sign-in from a device or network we have not seen before (${esc(where)}) at ${esc(when)}.</p><p>If this was you, nothing to do. If not, <a href="${esc(clientUrl())}/forgot-password">reset your password now</a>.</p>`) });
export const sendPasswordChanged = (user) => sendMail({ to: user.email, subject: `Your ${APP} password was changed`,
  text: `Hi ${user.name},\n\nYour password was just changed and other sessions were signed out. If this was not you, reset it now: ${clientUrl()}/forgot-password\n`,
  html: wrap('Password changed', `<p>Hi ${esc(user.name)},</p><p>Your password was just changed and other sessions were signed out. If this was not you, <a href="${esc(clientUrl())}/forgot-password">reset it now</a>.</p>`) });
