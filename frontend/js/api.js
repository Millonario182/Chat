import { API_URL } from './config.js';

const KEY = 'gc_token';
export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export async function api(path, { method = 'GET', body, noRedirect = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Revisa tu conexión a Internet.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !noRedirect) {
    clearToken();
    location.replace('login.html');
  }
  if (!res.ok) {
    const err = new Error(data.error || `Error ${res.status}`);
    err.status = res.status;
    err.field = data.field;
    throw err;
  }
  return data;
}
