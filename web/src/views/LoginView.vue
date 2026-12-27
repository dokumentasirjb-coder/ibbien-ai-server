<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../composables/useTheme';

const router = useRouter();
const authStore = useAuthStore();
const { theme, toggleTheme } = useTheme();

const email = ref('');
const password = ref('');
const showPassword = ref(false);

async function handleSubmit() {
  const ok = await authStore.login({
    email: email.value,
    password: password.value,
  });
  if (ok) {
    router.replace({ name: 'chat' });
  }
}
</script>

<template>
  <main class="auth-page">
    <div class="auth-grid-bg" aria-hidden="true"></div>
    <div class="auth-glow-orb auth-glow-indigo" aria-hidden="true"></div>
    <div class="auth-glow-orb auth-glow-cyan" aria-hidden="true"></div>

    <button
      type="button"
      class="theme-icon-btn auth-theme-btn"
      :title="theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'"
      :aria-label="theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'"
      @click="toggleTheme"
    >
      <svg v-if="theme === 'dark'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="5"></circle>
        <line x1="12" y1="1" x2="12" y2="3"></line>
        <line x1="12" y1="21" x2="12" y2="23"></line>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
        <line x1="1" y1="12" x2="3" y2="12"></line>
        <line x1="21" y1="12" x2="23" y2="12"></line>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
      </svg>
      <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
      </svg>
    </button>

    <section class="auth-card">
      <div class="auth-brand-center">
        <div class="brand-sparkle-badge brand-sparkle-lg">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2L14.35 9.65L22 12L14.35 14.35L12 22L9.65 14.35L2 12L9.65 9.65L12 2Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <h1 class="auth-title">IBBIEN AI</h1>
        <p class="auth-subtitle">Masuk untuk melanjutkan percakapan</p>
      </div>

      <div v-if="authStore.error" class="alert-error" role="alert">
        {{ authStore.error }}
      </div>

      <form class="auth-form" @submit.prevent="handleSubmit">
        <div class="form-group">
          <label class="form-label" for="login-email">Email</label>
          <div class="input-field-wrap">
            <span class="input-icon-left" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>
              </svg>
            </span>
            <input
              id="login-email"
              v-model="email"
              type="email"
              class="form-input has-left-icon"
              placeholder="nama@email.com"
              autocomplete="email"
              required
            />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="login-password">Kata Sandi</label>
          <div class="input-field-wrap">
            <span class="input-icon-left" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
            </span>
            <input
              id="login-password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              class="form-input has-left-icon has-right-icon"
              placeholder="Masukkan kata sandi"
              autocomplete="current-password"
              required
            />
            <button
              type="button"
              class="input-icon-right"
              :aria-label="showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'"
              @click="showPassword = !showPassword"
            >
              <svg v-if="showPassword" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                <line x1="1" y1="1" x2="23" y2="23"></line>
              </svg>
              <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
            </button>
          </div>
        </div>

        <button type="submit" class="btn btn-gradient btn-block" :disabled="authStore.loading">
          {{ authStore.loading ? 'Memproses...' : 'Masuk' }}
        </button>
      </form>

      <p class="auth-footer">
        Belum punya akun?
        <RouterLink to="/register">Daftar akun baru</RouterLink>
      </p>
    </section>
  </main>
</template>
