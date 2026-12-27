const API_URL_KEY = 'uas_ai_api_url';
const TOKEN_KEY = 'uas_ai_token';
const USER_KEY = 'uas_ai_user';
const THEME_KEY = 'ibbien_ai_theme';
const SELECTED_MODEL_KEY = 'ibbien_ai_selected_model';
const DEFAULT_API_URL = 'http://127.0.0.1:8000/api';

export function getSelectedModel() {
  try {
    const saved = localStorage.getItem(SELECTED_MODEL_KEY);
    if (['local_fast', 'local_smart'].includes(saved)) {
      return saved;
    }
    localStorage.setItem(SELECTED_MODEL_KEY, 'local_fast');
    return 'local_fast';
  } catch {
    return 'local_fast';
  }
}

export function setSelectedModel(modelKey) {
  const valid = ['local_fast', 'local_smart'].includes(modelKey) ? modelKey : 'local_fast';
  try {
    localStorage.setItem(SELECTED_MODEL_KEY, valid);
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
  return valid;
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  if (resolved === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  return resolved;
}

export function setTheme(theme) {
  const resolved = applyTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, resolved);
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
  window.dispatchEvent(new CustomEvent('ibbien:theme-updated', { detail: resolved }));
  return resolved;
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  return setTheme(next);
}

export function waktu_sekarang() {
  const sekarang = new Date();
  return sekarang.toLocaleString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatWaktuSingkat(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatJam(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function normalizeApiUrl(rawUrl) {
  let clean = String(rawUrl || '').trim();
  if (!clean) return DEFAULT_API_URL;
  clean = clean.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  if (!/\/api$/i.test(clean)) {
    clean = `${clean}/api`;
  }
  return clean;
}

export function getApiUrl() {
  try {
    const stored = localStorage.getItem(API_URL_KEY);
    return stored ? normalizeApiUrl(stored) : DEFAULT_API_URL;
  } catch {
    return DEFAULT_API_URL;
  }
}

export function setApiUrl(url) {
  const normalized = normalizeApiUrl(url);
  localStorage.setItem(API_URL_KEY, normalized);
  return normalized;
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setUser(user) {
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_KEY);
  }
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderSafeMarkdown(rawText) {
  const escaped = escapeHtml(rawText);
  const codeBlocks = [];

  let formatted = escaped.replace(/```([\s\S]*?)```/g, (_, code) => {
    const index = codeBlocks.length;
    codeBlocks.push(`<pre><code>${code.trim()}</code></pre>`);
    return `@@CODE_BLOCK_${index}@@`;
  });

  formatted = formatted
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br />');

  codeBlocks.forEach((block, index) => {
    formatted = formatted.replace(`@@CODE_BLOCK_${index}@@`, block);
  });

  return formatted;
}

export async function apiRequest(endpoint, options = {}) {
  const {
    method = 'GET',
    body = undefined,
    timeout = 60000,
    auth = true,
  } = options;

  const baseUrl = getApiUrl();
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${baseUrl}${path}`;

  const headers = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const hasTimeout = typeof timeout === 'number' && timeout > 0;
  const timer = hasTimeout ? window.setTimeout(() => controller.abort(), timeout) : null;

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: hasTimeout ? controller.signal : undefined,
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : null;

    if (response.status === 401 && auth) {
      clearAuth();
      window.dispatchEvent(new CustomEvent('uas:unauthorized'));
      const error = new Error(data?.message || 'Sesi login telah berakhir. Silakan masuk kembali.');
      error.status = 401;
      throw error;
    }

    if (!response.ok) {
      let message = data?.message || `Permintaan gagal (HTTP ${response.status}).`;
      if (data?.errors && typeof data.errors === 'object') {
        const firstKey = Object.keys(data.errors)[0];
        if (firstKey && Array.isArray(data.errors[firstKey]) && data.errors[firstKey][0]) {
          message = data.errors[firstKey][0];
        }
      }
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutError = new Error('Permintaan melewati batas waktu (timeout). Silakan coba lagi.');
      timeoutError.status = 504;
      throw timeoutError;
    }
    if (!err.status) {
      const netError = new Error(`Tidak dapat terhubung ke server API (${baseUrl}). Periksa URL API atau jaringan Anda.`);
      netError.status = 0;
      throw netError;
    }
    throw err;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

export async function apiStreamRequest(endpoint, options = {}) {
  const { body = undefined, onEvent = () => {}, signal = undefined } = options;
  const baseUrl = getApiUrl();
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${baseUrl}${path}`;

  const headers = {
    Accept: 'text/event-stream',
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    const netError = new Error(`Tidak dapat terhubung ke server API (${baseUrl}). Periksa URL API atau jaringan Anda.`);
    netError.status = 0;
    throw netError;
  }

  if (response.status === 401) {
    clearAuth();
    window.dispatchEvent(new CustomEvent('uas:unauthorized'));
    const error = new Error('Sesi login telah berakhir. Silakan masuk kembali.');
    error.status = 401;
    throw error;
  }

  if (!response.ok) {
    let errMessage = `Permintaan gagal (HTTP ${response.status}).`;
    let errCode = null;
    try {
      const errData = await response.json();
      if (errData?.message) errMessage = errData.message;
      if (errData?.code) errCode = errData.code;
    } catch {
      // Abaikan jika respons bukan JSON
    }
    const error = new Error(errMessage);
    error.status = response.status;
    error.code = errCode;
    throw error;
  }

  if (!response.body) {
    throw new Error('Perangkat tidak mendukung streaming respons.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const parseLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const jsonText = line.slice(5).trim();
    if (!jsonText) return;
    let evt = null;
    try {
      evt = JSON.parse(jsonText);
    } catch {
      return;
    }
    onEvent(evt);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    lines.forEach(parseLine);
  }

  if (buffer.trim()) {
    parseLine(buffer);
  }
}
