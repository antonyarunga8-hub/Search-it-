import { Queue, Worker, createPostgresBackend, type Processor } from 'bullmq';
import { Redis } from 'ioredis';

export const QUEUE_NAME = 'search-it';
export const JOBS = {
  MONITORS: { every: 5 * 60_000, label: 'Re-check monitored domains' },
  PUBLISH: { every: 60_000, label: 'Publish scheduled content' },
  FOLLOW_UPS: { every: 5 * 60_000, label: 'Send follow-up reminders' },
  BILLING: { every: 60 * 60_000, label: 'Renewals and overdue subscriptions' },
  CLAIMS: { every: 24 * 3_600_000, label: 'Re-check domain ownership records' },
  AUDIT_CHECK: { every: 24 * 3_600_000, label: 'Verify the audit log chain' },
  RETENTION: { every: 24 * 3_600_000, label: 'Delete expired records' },
  PROBES: { every: 10 * 60_000, label: 'Check integration health' },
} as const;
export type JobName = keyof typeof JOBS;

/** Redis when REDIS_URL is set. Otherwise BullMQ's own PostgreSQL backend, so a small deployment needs one datastore. */
export const queueBackend = (): 'redis' | 'postgres' => (process.env.REDIS_URL ? 'redis' : 'postgres');
export function createQueue(): Queue {
  const defaultJobOptions = { attempts: 3, backoff: { type: 'exponential' as const, delay: 5000 }, removeOnComplete: { count: 200 }, removeOnFail: { count: 500 } };
  return queueBackend() === 'redis'
    ? new Queue(QUEUE_NAME, { connection: new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }), defaultJobOptions })
    : (new Queue(QUEUE_NAME, { connection: { connectionString: process.env.DATABASE_URL!, migrate: true, max: 5 } as never, defaultJobOptions }, createPostgresBackend as never) as Queue);
}
export function createWorker(processor: Processor): Worker {
  const common = { concurrency: 4, lockDuration: 5 * 60_000 };
  return queueBackend() === 'redis'
    ? new Worker(QUEUE_NAME, processor, { connection: new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }), ...common })
    : (new Worker(QUEUE_NAME, processor, { connection: { connectionString: process.env.DATABASE_URL!, migrate: true, max: 5 } as never, ...common }, createPostgresBackend as never) as Worker);
}
