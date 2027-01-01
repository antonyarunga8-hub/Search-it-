'use client';
import { api, apiBase, openExternal } from './client';
import { useCallback, useEffect, useState } from 'react';
import type { ApiClientError, Entitlements, Permission, PlanId, Role } from '@search-it/contracts';

export { api, apiBase, openExternal };
export interface Me { id: string; email: string; name: string; roles: Role[]; emailVerified: boolean; emailDelivery: boolean; mfaEnabled: boolean; mfaSession: boolean; marketingConsent: boolean; emailAlerts: boolean; createdAt: string; permissions: Permission[]; plan: PlanId; entitlements: Entitlements; unread: number }
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<ApiClientError | null>(null), [loading, setLoading] = useState(!!path);
  const reload = useCallback(async () => { if (!path) return; setLoading(true); try { setData(await api<T>(path)); setError(null); } catch (e) { setError(e as ApiClientError); } finally { setLoading(false); } }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}
export const when = (d: string | Date | null | undefined, time = true) => (d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', ...(time ? { timeStyle: 'short' } : {}), ...(time ? {} : { timeZone: 'UTC' }) }).format(new Date(d)) : 'Never');
export const money = (minor: number, currency: string) => new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 100);
export const label = (s: string) => { const t = s.replaceAll('_', ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
export function save(name: string, text: string, type: string) { const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); URL.revokeObjectURL(u); }
