const STORAGE_KEY = 'lox.admin.apiBase';
const HOSTS_KEY = 'lox.admin.apiHosts';
export const DEFAULT_API_BASE = '/admin/api';
export let API_BASE = DEFAULT_API_BASE;

if (typeof window !== 'undefined') {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored) {
    API_BASE = stored;
  }
}

export function setApiBase(next: string | null): void {
  const value = next && next.trim() ? next.trim() : DEFAULT_API_BASE;
  API_BASE = value;
  if (typeof window === 'undefined') return;
  if (value === DEFAULT_API_BASE) {
    window.localStorage.removeItem(STORAGE_KEY);
  } else {
    window.localStorage.setItem(STORAGE_KEY, value);
  }
}

export function buildApiBase(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const rawHost = trimmed.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const host = rawHost.split(':')[0];
  if (!host) return null;
  return `http://${host}:7090${DEFAULT_API_BASE}`;
}

export function formatApiBaseForInput(base: string): string {
  if (!base || base === DEFAULT_API_BASE) return '';
  const cleaned = base.replace(/\/+$/, '');
  const withoutPath = cleaned.replace(/\/admin\/api$|\/api$/i, '');
  const withoutProtocol = withoutPath.replace(/^https?:\/\//i, '');
  return withoutProtocol.replace(/:7090$/i, '');
}

export function getApiHostHistory(): string[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(HOSTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as string[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => typeof entry === 'string' && entry.trim().length > 0);
  } catch {
    return [];
  }
}

export function addApiHost(host: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = host.trim();
  if (!trimmed) return;
  const hosts = getApiHostHistory();
  const nextHosts = [trimmed, ...hosts.filter((entry) => entry !== trimmed)].slice(0, 6);
  window.localStorage.setItem(HOSTS_KEY, JSON.stringify(nextHosts));
}

export function removeApiHost(host: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = host.trim();
  if (!trimmed) return;
  const nextHosts = getApiHostHistory().filter((entry) => entry !== trimmed);
  if (nextHosts.length === 0) {
    window.localStorage.removeItem(HOSTS_KEY);
    return;
  }
  window.localStorage.setItem(HOSTS_KEY, JSON.stringify(nextHosts));
}
