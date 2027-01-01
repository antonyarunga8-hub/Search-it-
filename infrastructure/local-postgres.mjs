// Runs a real PostgreSQL server from npm-distributed binaries, for machines without Docker.
// Usage: pnpm db:local            (keeps running; Ctrl+C stops it)
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const port = Number(process.env.LOCAL_PG_PORT ?? 55432);
const databaseDir = resolve(import.meta.dirname, '../.local/postgres');
const pg = new EmbeddedPostgres({ databaseDir, user: 'searchit', password: 'searchit-local', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: (m) => console.error(String(m)) });
if (!existsSync(resolve(databaseDir, 'PG_VERSION'))) await pg.initialise();
await pg.start();
for (const db of ['searchit', 'searchit_test']) { try { await pg.createDatabase(db); } catch (e) { if (!/already exists/i.test(String(e?.message ?? e))) throw e; } }
console.log(`PostgreSQL is ready on localhost:${port} (databases: searchit, searchit_test)`);
const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
