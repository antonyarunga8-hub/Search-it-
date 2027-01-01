// Fails when a tracked or about-to-be-tracked file looks like it contains a credential or a local env file.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 64e6 }).split('\0').filter(Boolean);
const RULES = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY/], ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/], ['Stripe key', /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/], ['Stripe webhook secret', /\bwhsec_[A-Za-z0-9]{24,}/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{50,}/], ['Google key', /\bAIza[0-9A-Za-z_-]{35}\b/], ['Search-it API key', /\bsik_[A-Za-z0-9_-]{40,}/],
  ['filled-in secret', /^(?:ENCRYPTION_KEY|AUDIT_KEY|[A-Z_]*(?:SECRET|PASSWORD|PASSKEY|API_KEY)[A-Z_]*)=(?!$|["']?(?:change|example|\$))\S{12,}/m],
];
const found = [];
for (const f of files) {
  if (/(^|\/)\.env(\.(?!example$).*)?$/.test(f)) found.push(`${f}: local environment file must not be committed`);
  let text; try { if (statSync(f).size > 2_000_000 || /\.(png|jpe?g|webp|webm|ico|icns|woff2?|lock)$/.test(f)) continue; text = readFileSync(f, 'utf8'); } catch { continue; }
  for (const [name, re] of RULES) { const m = re.exec(text); if (m) found.push(`${f}:${text.slice(0, m.index).split('\n').length}: ${name}`); }
}
if (found.length) { console.error('Possible secrets found:\n' + found.join('\n')); process.exit(1); }
console.log(`No secrets found in ${files.length} files.`);
