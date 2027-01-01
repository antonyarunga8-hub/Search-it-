import { describe, expect, it } from 'vitest';
import { assess } from '@search-it/shared';
import { diffReports, parseRdap, checkOwnership, CLAIM_PREFIX } from '@search-it/domain-intelligence';
import { check, healthy, report } from '../support/fixtures.ts';
const swap = (id: string, over: object) => healthy().map((c) => (c.id === id ? { ...c, ...over } : c));
describe('risk rules', () => {
  it('reports no warnings only when the essential sources answered', () => expect(assess(healthy()).risk).toBe('NO_WARNINGS_FOUND'));
  it('treats a listed site as high risk', () => expect(assess(swap('reputation.fixture', { status: 'FAIL' })).risk).toBe('HIGH_RISK'));
  it('treats a brand imitation as high risk', () => expect(assess(swap('identity.lookalike', { status: 'FAIL' })).risk).toBe('HIGH_RISK'));
  it('treats a bad certificate as a caution', () => expect(assess(swap('tls.certificate', { status: 'FAIL' })).risk).toBe('CAUTION'));
  it.each(['tls.certificate', 'http.availability', 'dns.records', 'reputation.fixture'])('never says "no warnings" when %s did not answer', (id) => { const a = assess(swap(id, { status: 'ERROR', succeeded: false })); expect(a.risk).toBe('INSUFFICIENT_EVIDENCE'); expect(a.notVerified.length).toBe(1); });
  it('an unavailable source never hides a listing from another', () => expect(assess([...swap('tls.certificate', { status: 'ERROR', succeeded: false }), check('reputation.other', 'reputation', { status: 'FAIL' })]).risk).toBe('HIGH_RISK'));
});
describe('changes between reports', () => {
  it('finds nothing when nothing changed', () => expect(diffReports(report('example.com'), report('example.com'))).toEqual([]));
  it('raises a high alert when risk gets worse', () => { const c = diffReports(report('example.com'), report('example.com', swap('reputation.fixture', { status: 'FAIL' }))); expect(c.some((x) => x.severity === 'HIGH')).toBe(true); });
});
it('reads dates and registrar from RDAP', () => { const r = parseRdap({ events: [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }, { eventAction: 'expiration', eventDate: '2030-01-01T00:00:00Z' }], entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar']]] }] }, Date.parse('2020-01-11T00:00:00Z')); expect(r).toMatchObject({ registrar: 'Example Registrar', ageDays: 10 }); });
describe('ownership proof', () => {
  it('accepts the exact record', async () => expect((await checkOwnership('example.com', 'abc', async () => [[CLAIM_PREFIX + 'abc']])).ok).toBe(true));
  it('refuses another token', async () => expect((await checkOwnership('example.com', 'abc', async () => [[CLAIM_PREFIX + 'abcd']])).ok).toBe(false));
  it('refuses when DNS fails', async () => expect((await checkOwnership('example.com', 'abc', async () => { throw new Error('x'); })).ok).toBe(false));
});
