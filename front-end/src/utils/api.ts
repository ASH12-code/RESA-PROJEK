const defaultApiUrl = import.meta.env.PROD ? 'http://localhost:3000' : '';
const apiBaseUrl = (import.meta.env.VITE_API_URL || defaultApiUrl).replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path}`;
}

export function mediaUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return apiUrl(path.startsWith('/') ? path : `/${path}`);
}

export function websocketUrl(): string {
  const url = new URL(apiBaseUrl || window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  return url.toString();
}
