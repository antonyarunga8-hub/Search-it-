import type { Confidence, CheckStatus, Dimension, EvidenceCheck } from '@search-it/contracts';
import { describeError } from './net-guard.js';

export interface CheckResult { status: CheckStatus; summary: string; data?: Record<string, unknown>; warnings?: string[]; confidence?: Confidence; succeeded?: boolean }
export interface CheckSpec { id: string; dimension: Dimension; title: string; source: { name: string; url?: string }; limitations?: string[]; confidence?: Confidence }

/** Runs one check, recording when it ran, how long it took and whether it produced evidence. */
export async function runCheck(spec: CheckSpec, fn: () => Promise<CheckResult>): Promise<EvidenceCheck> {
  const t = Date.now(), checkedAt = new Date(t).toISOString();
  let r: CheckResult;
  try { r = await fn(); } catch (e) { r = { status: 'ERROR', summary: describeError(e) }; }
  const succeeded = r.succeeded ?? !['ERROR', 'UNAVAILABLE', 'NOT_CONFIGURED'].includes(r.status);
  return { ...spec, limitations: spec.limitations ?? [], status: r.status, succeeded, summary: r.summary, checkedAt, durationMs: Date.now() - t, confidence: r.confidence ?? spec.confidence ?? 'MEDIUM', warnings: r.warnings ?? [], ...(r.data ? { data: r.data } : {}) };
}
