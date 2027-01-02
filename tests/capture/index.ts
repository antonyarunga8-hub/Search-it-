/** Writes assets/screenshots/SCREENSHOT-INDEX.md from library.ts and the pictures that exist. Usage: node capture/index.ts */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LIBRARY } from './library.ts';
import { ROOT } from './session.ts';
const DIR = resolve(ROOT, 'assets/screenshots');
const GROUPS: [dir: string, title: string, platform: string, environment: string, ready: string][] = [
  ['web', 'Web', 'Web, Chromium', 'New local installation on a GitHub Linux machine', 'Yes, with the limits below'],
  ['admin', 'Administration', 'Web, Chromium', 'Same installation', 'Yes, with the limits below'], ['security', 'Security', 'Web, Chromium', 'Same installation', 'Yes'], ['marketing', 'Marketing', 'Web, Chromium', 'Same installation', 'Yes. Email campaigns need an email service'], ['brand', 'Brand', 'Web, Chromium', 'Same installation', 'Yes'],
  ['desktop/windows', 'Windows', 'Windows, Tauri', 'Built app on a GitHub Windows machine, opened with a debugging port that releases do not have', 'No: unsigned'], ['desktop/linux', 'Linux', 'Linux, Tauri', 'Built app on a GitHub Ubuntu 22.04 machine with a virtual screen', 'Yes, unsigned'], ['desktop/macos', 'macOS', 'macOS, Tauri', 'Built app on a GitHub Mac', 'No: unsigned and not notarised'],
  ['mobile/android', 'Android', 'Android 15 emulator, Pixel 7 size', 'Release build on a GitHub Linux machine. This build may use plain HTTP to reach its test server', 'No: signed with a test key'], ['mobile/ios', 'iPhone', 'iPhone simulator', 'Release build on a GitHub Mac', 'No: simulator build'],
];
const files = (d: string) => (existsSync(resolve(DIR, d)) ? readdirSync(resolve(DIR, d)).filter((f) => f.endsWith('.jpg')).sort() : []);
const jpeg = (p: string) => { const b = readFileSync(p); return b[0] === 0xff && b[1] === 0xd8 && b.at(-2) === 0xff && b.at(-1) === 0xd9; };
const day = (p: string) => execFileSync('git', ['log', '-1', '--format=%cs', '--', p], { cwd: ROOT, encoding: 'utf8' }).trim() || new Date().toISOString().slice(0, 10);
let count = 0; const body = GROUPS.map(([dir, title, platform, environment, ready]) => {
  const list = files(dir); if (!list.length) return `## ${title}\n\nNo picture exists yet. Nothing is shown in its place.\n`;
  count += list.length;
  return `## ${title}\n\n- Platform: ${platform}\n- Environment: ${environment}\n- Production-ready: ${ready}\n\n| File | Feature | Shows | Captured |\n|---|---|---|---|\n${list.map((f) => { const k = `${dir}/${f.slice(0, -4)}`, m = LIBRARY[k]; if (!m) throw new Error(`${k} has no entry in library.ts`); if (!jpeg(resolve(DIR, `${k}.jpg`))) throw new Error(`${k}.jpg is not a complete JPEG`); return `| [${f}](${dir}/${f}) | ${m[0]} | ${m[1]} | ${day(`assets/screenshots/${k}.jpg`)} |`; }).join('\n')}\n`;
}).join('\n');
writeFileSync(resolve(DIR, 'SCREENSHOT-INDEX.md'), `# Screenshot index

<!-- Written by tests/capture/index.ts. Change tests/capture/library.ts instead. -->

${count} JPEG pictures of the running application. None is a mockup.

- The installations were new and empty, so many staff pages show no records. Nothing was invented to fill them.
- The accounts ending in \`search-it.local\` were made by the capture scripts. They belong to no one.
- Domain results came from live checks and can differ today. [checks.txt](checks.txt) lists them.
- \`malware.testcategory.com\` and \`expired.badssl.com\` are public test sites that exist to trigger warnings.
- No AI, email or payment provider was connected, and the pages say so. "Production-ready" describes the screen's own software, not those services.

To take them again, see [testing](../../docs/development/testing.md#screenshots-and-video).

${body}`);
console.log(`${count} pictures listed`);
