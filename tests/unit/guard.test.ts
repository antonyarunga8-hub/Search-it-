import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BlockedRequestError, isPublicAddress, pinAddress, safeFetch } from '@search-it/domain-intelligence';
describe('request guard (SSRF)', () => {
  it.each(['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', 'nonsense'])('blocks %s', (a) => expect(isPublicAddress(a)).toBe(false));
  it.each(['8.8.8.8', '2606:4700:4700::1111', '64:ff9b::808:808'])('allows %s', (a) => expect(isPublicAddress(a)).toBe(true));
  it('rejects a host when any answer is private', async () => { await expect(pinAddress('mixed.example', async () => ['8.8.8.8', '10.0.0.5'])).rejects.toBeInstanceOf(BlockedRequestError); });
  it('looks up each host once, so rebinding cannot change the target', async () => { let calls = 0; expect(await pinAddress('rebind.example', async () => (calls++ ? ['127.0.0.1'] : ['8.8.8.8']))).toBe('8.8.8.8'); expect(calls).toBe(1); });
  let s: Server, hits = 0, port = 0; beforeAll(async () => { s = createServer((_q, r) => { hits++; r.end('secret'); }); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); port = (s.address() as { port: number }).port; }); afterAll(() => s.close());
  it('never reaches a local service, by address, name or port', async () => { for (const u of [`http://127.0.0.1:${port}/`, `http://local.example:${port}/`]) await expect(safeFetch(u, { ports: [port], resolve: async () => ['127.0.0.1'] })).rejects.toBeInstanceOf(BlockedRequestError); expect(hits).toBe(0); });
  it.each(['ftp://example.com/', 'http://user:pw@example.com/', 'http://example.com:22/', 'gopher://example.com/'])('refuses %s', async (u) => { await expect(safeFetch(u, { resolve: async () => ['8.8.8.8'] })).rejects.toBeInstanceOf(BlockedRequestError); });
});
