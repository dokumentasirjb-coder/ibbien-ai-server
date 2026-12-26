import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { setUnauthorizedHandler } from './api/axios';
import { useAuthStore } from './stores/auth';
import { useChatStore } from './stores/chat';
import { initTheme } from './composables/useTheme';
import './style.css';

initTheme();

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);

setUnauthorizedHandler(() => {
  const authStore = useAuthStore(pinia);
  const chatStore = useChatStore(pinia);
  authStore.clearAuth();
  chatStore.reset();
  if (router.currentRoute.value.name !== 'login' && router.currentRoute.value.name !== 'register') {
    router.replace({ name: 'login' });
  }
});

app.mount('#app');
