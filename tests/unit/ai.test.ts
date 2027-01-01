import { describe, expect, it } from 'vitest';
import { groundExplanation, ruleBasedExplanation, ruleBasedQuery, costMicroUsd, createProvider } from '@search-it/ai';
import { healthy, report } from '../support/fixtures.ts';
describe('AI grounding', () => {
  const r = report('example.com');
  it('drops points that cite evidence which does not exist', () => { const g = groundExplanation({ summary: 'ok', points: [{ text: 'real', evidenceIds: ['dns.records'] }, { text: 'invented', evidenceIds: ['made.up'] }, { text: 'none', evidenceIds: [] }], recommendations: [], notKnown: [] }, r); expect(g.points.map((p) => p.text)).toEqual(['real']); });
  it('the rule-based explanation never promises safety', () => { const t = JSON.stringify(ruleBasedExplanation(r)).toLowerCase(); expect(t).not.toMatch(/\b(is|are) safe\b|100%|guaranteed/); });
  it('explains high risk plainly', () => { const bad = report('example.com', healthy().map((c) => (c.dimension === 'reputation' ? { ...c, status: 'FAIL' as const } : c))); expect(ruleBasedExplanation(bad).recommendations.length).toBeGreaterThan(0); });
});
it('reads everyday search words without AI', () => expect(ruleBasedQuery('risky shops registered in the last 30 days')).toMatchObject({ registeredWithinDays: 30, risk: 'HIGH_RISK' }));
it('prices usage', () => expect(costMicroUsd('claude-opus-5-6', 1000, 100)).toBe(6000));
it('has no provider without a key', () => { delete process.env.ANTHROPIC_API_KEY; expect(createProvider()).toBeNull(); });
it('does not read "no warnings" as a warning', () => expect(ruleBasedQuery('kenyan banks with no warnings').risk).toBe('NO_WARNINGS_FOUND'));
