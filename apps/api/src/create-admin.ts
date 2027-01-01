/** Creates the first administrator, or promotes an existing account. Reads the password from ADMIN_PASSWORD or a prompt. */
import { createInterface } from 'node:readline/promises';
import { email as emailSchema, password as passwordSchema } from '@search-it/contracts';
import { appendAudit, createPrisma } from '@search-it/database';
import { hashPassword, weak } from './auth.controller.js';

const db = createPrisma(), rl = createInterface({ input: process.stdin, output: process.stdout });
const email = emailSchema.parse(process.env.ADMIN_EMAIL ?? (await rl.question('Email: ')));
const existing = await db.user.findUnique({ where: { email } });
if (existing) await db.user.update({ where: { email }, data: { roles: [...new Set([...existing.roles, 'ADMIN'])] } });
else {
  const name = process.env.ADMIN_NAME ?? (await rl.question('Name: '));
  const pw = passwordSchema.parse(process.env.ADMIN_PASSWORD ?? (await rl.question('Password (12 or more characters; it will be visible): '))); weak(pw, email, name);
  await db.user.create({ data: { email, name, passwordHash: await hashPassword(pw), roles: ['USER', 'ADMIN'] } });
}
await appendAudit(db, process.env.AUDIT_KEY!, { actor: 'command line', action: 'admin.created', target: email });
console.log(`${existing ? 'Promoted' : 'Created'} ${email}. Sign in and turn on two-step verification to use the admin tools.`);
rl.close(); await db.$disconnect();
