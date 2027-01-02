import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { appendAudit, createPrisma, getSettings, type PrismaClient } from '@search-it/database';
import { createProvider, type AiProvider } from '@search-it/ai';
import { createQueue, runAndRecord } from '@search-it/workers';
import type { Queue } from 'bullmq';
import { HttpException } from '@nestjs/common';

export class AppError extends HttpException { constructor(status: number, code: string, message: string, details?: unknown) { super({ code, message, details }, status); } }
export const notFound = (what = 'That item') => new AppError(404, 'NOT_FOUND', `${what} was not found.`);

export interface Actor { id: string | null; email: string; ip?: string | null }

/** Shared services. Kept as one provider so every module writes audit and security records the same way. */
@Injectable()
export class Core implements OnModuleDestroy {
  readonly db: PrismaClient = createPrisma();
  readonly key: Buffer;
  readonly auditKey: string;
  readonly appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  /** Origins of the desktop and mobile apps, which sign in with a bearer token. */
  readonly appOrigins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  /** Replaced in tests so they never call live services. */
  ai: AiProvider | null = createProvider();
  verify: typeof runAndRecord = runAndRecord;
  private q?: Queue;
  constructor() {
    this.key = Buffer.from(process.env.ENCRYPTION_KEY ?? '', 'base64');
    if (this.key.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded.');
    this.auditKey = process.env.AUDIT_KEY ?? '';
    if (this.auditKey.length < 32) throw new Error('AUDIT_KEY must be at least 32 characters.');
  }
  get queue(): Queue { return (this.q ??= createQueue()); }
  audit(a: Actor, action: string, target?: string | null, detail?: unknown) { return appendAudit(this.db, this.auditKey, { actorId: a.id, actor: a.email, action, target: target ?? null, detail, ip: a.ip ?? null }); }
  security(kind: string, severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', message: string, x: { ip?: string | null; userId?: string | null } = {}) { return this.db.securityEvent.create({ data: { kind, severity, message, ip: x.ip ?? null, userId: x.userId ?? null } }); }
  settings() { return getSettings(this.db); }
  /** Atomic fixed-window counter shared by every API instance. */
  async hit(key: string, limit: number, seconds: number): Promise<{ ok: boolean; count: number; retryAfter: number }> {
    const window = Math.floor(Date.now() / (seconds * 1000)), id = `${key}:${window}`, expires = new Date((window + 1) * seconds * 1000);
    const rows = await this.db.$queryRaw<{ count: number }[]>`INSERT INTO "RateBucket" ("key", "count", "expiresAt") VALUES (${id}, 1, ${expires}) ON CONFLICT ("key") DO UPDATE SET "count" = "RateBucket"."count" + 1 RETURNING "count"`;
    return { ok: rows[0]!.count <= limit, count: rows[0]!.count, retryAfter: Math.max(1, Math.ceil((expires.getTime() - Date.now()) / 1000)) };
  }
  async metric(name: string, source = 'direct') {
    const day = new Date(new Date().toISOString().slice(0, 10));
    await this.db.metric.upsert({ where: { day_name_source: { day, name, source } }, create: { day, name, source, count: 1 }, update: { count: { increment: 1 } } });
  }
  async onModuleDestroy() { await this.q?.close(); await this.db.$disconnect(); }
}
