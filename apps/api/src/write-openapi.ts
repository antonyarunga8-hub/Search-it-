import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, openApi } from './app.js';

const app = await createApp({ quiet: true });
await app.init();
const doc = openApi(app), out = resolve(import.meta.dirname, '../../../docs/api/openapi.json');
writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
console.log(`Wrote ${Object.keys(doc.paths).length} paths to docs/api/openapi.json`);
await app.close(); process.exit(0);
