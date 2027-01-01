import 'server-only';
const base = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
/** Reads public data on the server. Returns null for "not found" and throws when the API is down. */
export async function serverGet<T>(path: string): Promise<T | null> {
  const r = await fetch(`${base}/api${path}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error(`The API answered ${r.status}.`);
  return r.json() as Promise<T>;
}
