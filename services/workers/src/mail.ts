import { createTransport } from 'nodemailer';
import type { IntegrationStatus } from '@search-it/contracts';
import { MAIL_LOGO } from './mail-logo.js';

export const mailConfigured = () => !!(process.env.SMTP_URL && process.env.MAIL_FROM);
export const mailStatus = (): IntegrationStatus => ({ id: 'email.smtp', name: 'Email (SMTP)', category: 'Messaging', state: mailConfigured() ? 'READY_PRODUCTION' : 'NOT_CONFIGURED', detail: mailConfigured() ? 'Transactional email is on.' : 'Email verification, password reset and email alerts are off until SMTP is set.', requiredEnv: ['SMTP_URL', 'MAIL_FROM'] });
const line = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 200);
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The same words in the brand's frame. All text is escaped first, and only web addresses become links. */
export function mailHtml(text: string): string {
  const body = text.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px">${escape(p).replace(/https?:\/\/[^\s<>]+/g, (u) => `<a href="${u}" style="color:#123a6b;word-break:break-all">${u}</a>`).replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f3f6f8;color:#101c2c;font:16px/1.55 Verdana,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #cfd8df;border-radius:14px;padding:28px"><img src="cid:logo" width="140" alt="Search-it" style="display:block;margin:0 0 24px">${body}</div></body></html>`;
}
/** Returns false when email is not configured. Callers must not claim that a message was sent. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailConfigured()) return false;
  const t = createTransport(process.env.SMTP_URL!);
  try { await t.sendMail({ from: process.env.MAIL_FROM!, to, subject: line(subject), text, html: mailHtml(text), attachments: [{ filename: 'search-it.png', content: Buffer.from(MAIL_LOGO, 'base64'), cid: 'logo', contentDisposition: 'inline' }] }); return true; } finally { t.close(); }
}
