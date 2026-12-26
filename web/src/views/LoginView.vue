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
    <section class="auth-card">
      <div class="auth-top-row">
        <div class="auth-brand">
          <div class="auth-logo">IB</div>
          <div>
            <h1 class="auth-title">IBBIEN AI</h1>
            <p class="auth-subtitle">Masuk untuk melanjutkan percakapan lintas perangkat</p>
          </div>
        </div>
        <button
          type="button"
          class="theme-toggle-btn"
          :title="theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'"
          @click="toggleTheme"
        >
          {{ theme === 'dark' ? '☀️' : '🌙' }}
        </button>
      </div>

      <div v-if="authStore.error" class="alert-error" role="alert">
        {{ authStore.error }}
      </div>

      <form @submit.prevent="handleSubmit">
        <div class="form-group">
          <label class="form-label" for="login-email">Email</label>
          <input
            id="login-email"
            v-model="email"
            type="email"
            class="form-input"
            placeholder="nama@contoh.com"
            autocomplete="email"
            required
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="login-password">Kata Sandi</label>
          <input
            id="login-password"
            v-model="password"
            type="password"
            class="form-input"
            placeholder="Masukkan kata sandi"
            autocomplete="current-password"
            required
          />
        </div>

        <button type="submit" class="btn btn-primary btn-block" :disabled="authStore.loading">
          {{ authStore.loading ? 'Memproses...' : 'Masuk' }}
        </button>
      </form>

      <p class="auth-footer">
        Belum punya akun?
        <RouterLink to="/register">Daftar sekarang</RouterLink>
      </p>
    </section>
  </main>
</template>
