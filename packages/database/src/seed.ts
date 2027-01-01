/** Loads reference data and the owner's own draft content. Creates no customers, checks, payments or metrics. Safe to run again. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPrisma } from './index.js';
import { CALENDAR, CAMPAIGNS, COMPETITORS, KEYWORDS } from './seed-marketing.js';

const db = createPrisma();
// Prices are a business decision, so paid plans start without one and are not for sale until an administrator sets it.
for (const [id, name, active] of [['FREE', 'Free', true], ['PRO', 'Pro', false], ['BUSINESS', 'Business', false]] as const) await db.plan.upsert({ where: { id }, create: { id, name, active, priceMinor: id === 'FREE' ? 0 : null }, update: {} });

const cats = new Map<string, string>();
for (const [name, slug] of [['Guides', 'guides'], ['Explainers', 'explainers'], ['For site owners', 'site-owners']] as const) cats.set(name, (await db.category.upsert({ where: { slug }, create: { name, slug }, update: {} })).id);
const dir = resolve(import.meta.dirname, '../../../content/articles');
for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
  const slug = f.slice(0, -3), [, head, body] = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/.exec(readFileSync(resolve(dir, f), 'utf8'))!;
  if (await db.content.findUnique({ where: { slug } })) continue;
  const m = Object.fromEntries(head!.split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  const snap = { type: 'POST', title: m.title!, slug, excerpt: m.excerpt ?? '', body: body!.trim(), seoTitle: m.seoTitle ?? null, seoDescription: m.seoDescription ?? null, tags: (m.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean), categoryId: cats.get(m.category ?? '') ?? null, coverId: null };
  // Drafts wait for a person to review and publish them.
  await db.content.create({ data: { ...snap, status: 'IN_REVIEW', revisions: { create: { version: 1, snapshot: snap, note: 'Imported from the repository' } } } });
}
const ids = new Map<string, string>();
for (const { key, startsAt, endsAt, ...c } of CAMPAIGNS) ids.set(key, (await db.campaign.upsert({ where: { key }, create: { key, ...c, startsAt: new Date(startsAt), endsAt: new Date(endsAt) }, update: {} })).id);
const n = new Map<string, number>();
for (const [date, channel, title, brief, audience, campaign, keyword, sourceUrl] of CALENDAR) {
  const base = `${date}:${channel}`, i = (n.get(base) ?? 0) + 1; n.set(base, i);
  await db.calendarEntry.upsert({ where: { key: `${base}:${i}` }, create: { key: `${base}:${i}`, date: new Date(date), channel, title, brief, audience, keyword: keyword ?? null, sourceUrl: sourceUrl ?? null, campaignId: ids.get(campaign)! }, update: {} });
}
for (const c of COMPETITORS) await db.competitor.upsert({ where: { name: c.name }, create: c, update: {} });
for (const [term, intent, targetPath, notes] of KEYWORDS) await db.keyword.upsert({ where: { term }, create: { term, intent, targetPath, notes: notes || null }, update: {} });
console.log(`Ready: ${await db.content.count()} articles awaiting review, ${CALENDAR.length} calendar entries, ${CAMPAIGNS.length} draft campaigns.`);
await db.$disconnect();
