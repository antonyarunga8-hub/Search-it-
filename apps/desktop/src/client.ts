import { invoke, isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { createClient } from '@search-it/contracts';
export const apiBase: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
// The sign-in token lives in the operating system's credential store. In a plain browser it is only kept in memory.
let memory: string | null = null, loaded = false;
const token = async () => { if (!loaded) { loaded = true; if (isTauri()) memory = await invoke<string | null>('token_get').catch(() => null); } return memory; };
async function keep(t: string | null) { memory = t; loaded = true; if (isTauri()) await invoke(t ? 'token_set' : 'token_clear', t ? { token: t } : {}); }
const request = createClient({ baseUrl: apiBase, getToken: token });
export const api: typeof request = async <T,>(path: string, init: Parameters<typeof request>[1] = {}) => {
  if (path === '/auth/login') { const r = await request<{ token?: string }>(path, { ...init, body: { ...(init.body as object), client: 'native' } }); if (r.token) await keep(r.token); return { ...r, token: undefined } as T; }
  if (path === '/auth/logout') { try { return await request<T>(path, init); } finally { await keep(null); } }
  const r = await request<T>(path, init); if (path === '/auth/delete') await keep(null); return r;
};
export const openExternal = (url: string) => { if (isTauri()) void openUrl(url); else window.open(url, '_blank', 'noopener'); };
