import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma, type PrismaClient } from './generated/client.js';

/**
 * Tamper-evident audit log. Every row's HMAC covers its content and the previous row's hash,
 * so editing, deleting or reordering rows breaks the chain. The key lives outside the database.
 */
export interface AuditInput { actorId?: string | null; actor: string; action: string; target?: string | null; detail?: unknown; ip?: string | null }
const GENESIS = '0'.repeat(64);
const LOCK = 727401;

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
function sign(key: string, prev: string, at: Date, e: AuditInput) {
  return createHmac('sha256', key).update(canonical([prev, at.toISOString(), e.actorId ?? null, e.actor, e.action, e.target ?? null, e.detail ?? null, e.ip ?? null])).digest('hex');
}
export async function appendAudit(db: PrismaClient, key: string, input: AuditInput) {
  const detail = input.detail === undefined ? undefined : JSON.parse(JSON.stringify(input.detail));
  const e = { ...input, detail };
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK})`;
    const last = await tx.auditEvent.findFirst({ orderBy: { seq: 'desc' }, select: { hash: true } });
    const prevHash = last?.hash ?? GENESIS, at = new Date();
    return tx.auditEvent.create({ data: { at, actorId: e.actorId ?? null, actor: e.actor, action: e.action, target: e.target ?? null, detail: detail ?? Prisma.JsonNull, ip: e.ip ?? null, prevHash, hash: sign(key, prevHash, at, e) } });
  }, { timeout: 15_000, maxWait: 15_000 });
}
export async function verifyAuditChain(db: PrismaClient, key: string): Promise<{ valid: boolean; checked: number; brokenAt?: number; head: string }> {
  let prev = GENESIS, cursor = 0, checked = 0;
  for (;;) {
    const rows = await db.auditEvent.findMany({ where: { seq: { gt: cursor } }, orderBy: { seq: 'asc' }, take: 1000 });
    if (!rows.length) return { valid: true, checked, head: prev };
    for (const r of rows) {
      const want = sign(key, prev, r.at, { ...r, detail: r.detail ?? null });
      if (r.prevHash !== prev || want.length !== r.hash.length || !timingSafeEqual(Buffer.from(want), Buffer.from(r.hash))) return { valid: false, checked, brokenAt: r.seq, head: prev };
      prev = r.hash; cursor = r.seq; checked++;
    }
  }
}
