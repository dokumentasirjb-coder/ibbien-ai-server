<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../composables/useTheme';

const router = useRouter();
const authStore = useAuthStore();
const { theme, toggleTheme } = useTheme();

const name = ref('');
const email = ref('');
const password = ref('');

async function handleSubmit() {
  const ok = await authStore.register({
    name: name.value,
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
            <p class="auth-subtitle">Buat akun baru — sinkron di Web dan Mobile</p>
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
          <label class="form-label" for="register-name">Nama Lengkap</label>
          <input
            id="register-name"
            v-model="name"
            type="text"
            class="form-input"
            placeholder="Contoh: Budi Santoso"
            autocomplete="name"
            required
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="register-email">Email</label>
          <input
            id="register-email"
            v-model="email"
            type="email"
            class="form-input"
            placeholder="nama@contoh.com"
            autocomplete="email"
            required
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="register-password">Kata Sandi</label>
          <input
            id="register-password"
            v-model="password"
            type="password"
            class="form-input"
            placeholder="Minimal 6 karakter"
            minlength="6"
            autocomplete="new-password"
            required
          />
        </div>

        <button type="submit" class="btn btn-primary btn-block" :disabled="authStore.loading">
          {{ authStore.loading ? 'Mendaftarkan...' : 'Daftar' }}
        </button>
      </form>

      <p class="auth-footer">
        Sudah punya akun?
        <RouterLink to="/login">Masuk di sini</RouterLink>
      </p>
    </section>
  </main>
</template>
