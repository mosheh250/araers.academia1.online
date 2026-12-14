import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // httpOnly session cookie
  timeout: 30000,
});

let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && onUnauthorized && !err.config?.url?.includes('/auth/')) onUnauthorized();
    return Promise.reject(err);
  },
);

/** Human-readable message from an axios error. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  if (err.code === 'ERR_NETWORK' || err.message === 'Network Error') return 'Cannot reach the RAERS server. Check your internet connection.';
  if (err.code === 'ECONNABORTED') return 'The request timed out. Check your connection and try again.';
  return err.response?.data?.error || err.message || fallback;
}

export const fieldErrors = (err) => err?.response?.data?.fields || {};

export const isNetworkError = (err) => !err?.response && (err?.code === 'ERR_NETWORK' || err?.code === 'ECONNABORTED' || err?.message === 'Network Error');

/** Download a file from an authenticated endpoint. */
export async function downloadFile(url, params, filename) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
