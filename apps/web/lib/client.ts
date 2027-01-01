import { createClient } from '@search-it/contracts';
/** Browser client. The session cookie is HttpOnly, so scripts never see it. The desktop app replaces this module. */
export const apiBase = '/api';
export const api = createClient({ baseUrl: apiBase });
export const openExternal = (url: string) => window.location.assign(url);
