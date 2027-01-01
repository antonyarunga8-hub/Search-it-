import { createTransport } from 'nodemailer';
import type { IntegrationStatus } from '@search-it/contracts';

export const mailConfigured = () => !!(process.env.SMTP_URL && process.env.MAIL_FROM);
export const mailStatus = (): IntegrationStatus => ({ id: 'email.smtp', name: 'Email (SMTP)', category: 'Messaging', state: mailConfigured() ? 'READY_PRODUCTION' : 'NOT_CONFIGURED', detail: mailConfigured() ? 'Transactional email is on.' : 'Email verification, password reset and email alerts are off until SMTP is set.', requiredEnv: ['SMTP_URL', 'MAIL_FROM'] });
const line = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 200);
/** Returns false when email is not configured. Callers must not claim that a message was sent. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailConfigured()) return false;
  const t = createTransport(process.env.SMTP_URL!);
  try { await t.sendMail({ from: process.env.MAIL_FROM!, to, subject: line(subject), text }); return true; } finally { t.close(); }
}
