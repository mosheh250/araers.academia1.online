import nodemailer from 'nodemailer';
import { config } from '../config/env.js';

let transporter = null;

export const isEmailConfigured = () => Boolean(config.email.host);

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.secure,
      auth: config.email.user ? { user: config.email.user, pass: config.email.password } : undefined,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporter;
}

/**
 * Send an email. Returns { status, providerMessageId?, error? } where status is
 * 'skipped' (not configured), 'sent' (accepted by the SMTP server) or 'failed'.
 * SMTP acceptance is NOT proof that the message reached the inbox.
 */
export async function sendEmail({ to, subject, text, html }) {
  if (!isEmailConfigured()) return { status: 'skipped', error: 'Email channel not configured (EMAIL_HOST is empty)' };
  if (!to) return { status: 'skipped', error: 'Contact has no email address' };
  try {
    const info = await getTransporter().sendMail({ from: config.email.from, to, subject, text, html });
    if (info.rejected?.length) return { status: 'failed', error: `Rejected by SMTP server: ${info.rejected.join(', ')}` };
    return { status: 'sent', providerMessageId: info.messageId };
  } catch (err) {
    return { status: 'failed', error: String(err.message || err).slice(0, 480) };
  }
}
