import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createClient, type ApiClientError, type Entitlements, type PlanId } from '@search-it/contracts';
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api';
// The token is kept in the Keychain or Android Keystore. The web preview keeps it in memory only.
const KEY = 'session'; let token: string | null = null, loaded = false; const listeners = new Set<() => void>();
async function read() { if (!loaded) { loaded = true; if (Platform.OS !== 'web') token = await SecureStore.getItemAsync(KEY).catch(() => null); } return token; }
/** Keeps the session only when the phone can store it safely. */
export async function setToken(t: string | null) {
  if (Platform.OS !== 'web') {
    if (t) await SecureStore.setItemAsync(KEY, t, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }).catch(() => { throw new Error('This phone could not store your sign-in safely, so you are not signed in. Unlock the phone and try again.'); });
    else await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  }
  token = t; loaded = true; listeners.forEach((f) => f());
}
export const api = createClient({ baseUrl: API_URL, getToken: read });
export interface Me { id: string; name: string; email: string; plan: PlanId; entitlements: Entitlements; mfaEnabled: boolean; unread: number }
export function useSession() { const [me, setMe] = useState<Me | null | undefined>(undefined); const load = useCallback(async () => { if (!(await read())) return setMe(null); try { setMe(await api<Me>('/auth/me')); } catch (e) { if ((e as ApiClientError).status === 401) await setToken(null); setMe(null); } }, []); useEffect(() => { void load(); listeners.add(load); return () => { listeners.delete(load); }; }, [load]); return me; }
export function useApi<T>(path: string | null) { const [data, setData] = useState<T | null>(null), [error, setError] = useState<ApiClientError | null>(null), [loading, setLoading] = useState(!!path); const reload = useCallback(async () => { if (!path) return; setLoading(true); try { setData(await api<T>(path)); setError(null); } catch (e) { setError(e as ApiClientError); } finally { setLoading(false); } }, [path]); useEffect(() => { void reload(); }, [reload]); return { data, error, loading, reload }; }
export const when = (d?: string | null) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never');
