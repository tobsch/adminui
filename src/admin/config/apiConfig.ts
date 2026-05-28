export const API_BASE = '/admin/api';

if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem('lox.admin.apiBase');
    window.localStorage.removeItem('lox.admin.apiHosts');
  } catch {
    // ignore
  }
}
