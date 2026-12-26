import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import api, { TOKEN_KEY, USER_KEY } from '../api/axios';

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) || '');
  const user = ref(readStoredUser());
  const loading = ref(false);
  const error = ref('');

  const isAuthenticated = computed(() => Boolean(token.value));

  function persistAuth(newToken, newUser) {
    token.value = newToken || '';
    user.value = newUser || null;

    if (token.value) {
      localStorage.setItem(TOKEN_KEY, token.value);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }

    if (user.value) {
      localStorage.setItem(USER_KEY, JSON.stringify(user.value));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  }

  function clearAuth() {
    persistAuth('', null);
    error.value = '';
  }

  function extractError(err, fallback) {
    const errors = err.response?.data?.errors;
    if (errors && typeof errors === 'object') {
      const firstKey = Object.keys(errors)[0];
      if (firstKey && Array.isArray(errors[firstKey]) && errors[firstKey][0]) {
        return errors[firstKey][0];
      }
    }
    return err.response?.data?.message || fallback;
  }

  async function login(credentials) {
    loading.value = true;
    error.value = '';
    try {
      const { data } = await api.post('/login', credentials);
      persistAuth(data.token, data.user);
      return true;
    } catch (err) {
      error.value = extractError(err, 'Gagal masuk. Periksa koneksi ke server API.');
      return false;
    } finally {
      loading.value = false;
    }
  }

  async function register(payload) {
    loading.value = true;
    error.value = '';
    try {
      const { data } = await api.post('/register', payload);
      persistAuth(data.token, data.user);
      return true;
    } catch (err) {
      error.value = extractError(err, 'Gagal mendaftar. Periksa kembali data Anda.');
      return false;
    } finally {
      loading.value = false;
    }
  }

  async function fetchMe() {
    if (!token.value) return false;
    try {
      const { data } = await api.get('/me');
      persistAuth(token.value, data.user);
      return true;
    } catch {
      return false;
    }
  }

  async function logout() {
    try {
      if (token.value) {
        await api.post('/logout');
      }
    } catch {
      // Tetap hapus sesi lokal walaupun token sudah tidak berlaku di server
    } finally {
      clearAuth();
    }
  }

  return {
    token,
    user,
    loading,
    error,
    isAuthenticated,
    login,
    register,
    fetchMe,
    logout,
    clearAuth,
  };
});
