import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from './generated/client.js';

export { PrismaClient, Prisma };
export type * from './generated/client.js';
export { appendAudit, verifyAuditChain, type AuditInput } from './audit.js';
export { getSettings, DEFAULT_SETTINGS, type PlatformSettings } from './settings.js';

export function createPrisma(url = process.env.DATABASE_URL): PrismaClient {
  if (!url) throw new Error('DATABASE_URL is not set.');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: Number(process.env.DATABASE_POOL ?? 10) }) });
}
