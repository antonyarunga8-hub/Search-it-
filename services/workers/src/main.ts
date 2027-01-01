import { createPrisma } from '@search-it/database';
import { JOBS, createQueue, createWorker, queueBackend, type JobName } from './queue.js';
import { runJob } from './jobs.js';

const auditKey = process.env.AUDIT_KEY;
if (!auditKey) throw new Error('AUDIT_KEY is not set.');
const db = createPrisma(), queue = createQueue();
for (const [name, j] of Object.entries(JOBS)) await queue.upsertJobScheduler(name, { every: j.every }, { name });
const log = (level: string, o: object) => console.log(JSON.stringify({ at: new Date().toISOString(), level, ...o }));
const worker = createWorker(async (job) => runJob(db, job.name as JobName, auditKey));
worker.on('completed', (job, result) => log('info', { job: job.name, result }));
worker.on('failed', (job, e) => log('error', { job: job?.name, error: e.message }));
worker.on('error', (e) => log('error', { error: e.message }));
log('info', { message: 'Worker started', backend: queueBackend() });
const stop = async () => { await worker.close(); await queue.close(); await db.$disconnect(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
