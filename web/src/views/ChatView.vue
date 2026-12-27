<script setup>
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useChatStore } from '../stores/chat';
import { useTheme } from '../composables/useTheme';
import SessionSidebar from '../components/SessionSidebar.vue';
import ChatBubble from '../components/ChatBubble.vue';
import ChatInput from '../components/ChatInput.vue';
import ConfirmModal from '../components/ConfirmModal.vue';

const SIDEBAR_COLLAPSED_KEY = 'ibbien_ai_sidebar_collapsed';

const router = useRouter();
const authStore = useAuthStore();
const chatStore = useChatStore();
const { theme, toggleTheme } = useTheme();

function readCollapsedState() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

const sidebarOpen = ref(false);
const sidebarCollapsed = ref(readCollapsedState());
const scrollContainer = ref(null);
const chatInputRef = ref(null);
const confirmState = ref({
  open: false,
  type: null,
  payload: null,
  title: '',
  message: '',
  confirmText: 'Ya',
  danger: true,
  loading: false,
});
let pollTimer = null;
let unmounted = false;

const quickPrompts = [
  'Jelaskan perbedaan REST API dan GraphQL secara singkat.',
  'Buatkan contoh fungsi rekursif faktorial dalam Python.',
  'Rangkum tips belajar struktur data untuk ujian.',
];

async function scrollToBottom(force = true) {
  await nextTick();
  const el = scrollContainer.value;
  if (!el) return;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  if (force || nearBottom) {
    el.scrollTop = el.scrollHeight;
  }
}

watch(
  () => chatStore.messages.length,
  (newLen, oldLen) => {
    if (newLen > oldLen || oldLen === 0) {
      scrollToBottom(true);
    }
  }
);

watch(
  () => {
    const last = chatStore.messages[chatStore.messages.length - 1];
    return last ? `${last.id}:${(last.content || '').length}` : '';
  },
  () => {
    if (chatStore.sending) {
      scrollToBottom(false);
    }
  }
);

function handleToggleSidebar() {
  if (window.innerWidth <= 768) {
    sidebarOpen.value = !sidebarOpen.value;
    return;
  }
  sidebarCollapsed.value = !sidebarCollapsed.value;
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed.value));
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

function handleNewChat() {
  chatStore.startNewChat();
  sidebarOpen.value = false;
  chatInputRef.value?.focus();
}

async function handleSelectSession(id) {
  await chatStore.selectSession(id);
  sidebarOpen.value = false;
  scrollToBottom();
}

function handleDeleteSession(session) {
  confirmState.value = {
    open: true,
    type: 'delete-session',
    payload: session.id,
    title: 'Hapus Percakapan',
    message: `Hapus sesi "${session.title || 'Percakapan Baru'}" beserta seluruh pesannya?`,
    confirmText: 'Hapus',
    danger: true,
    loading: false,
  };
}

async function handleSend(text) {
  await chatStore.sendMessage(text);
  scrollToBottom();
}

function handleLogout() {
  confirmState.value = {
    open: true,
    type: 'logout',
    payload: null,
    title: 'Keluar dari IBBIEN AI',
    message: 'Apakah Anda yakin ingin keluar dari akun ini?',
    confirmText: 'Keluar',
    danger: true,
    loading: false,
  };
}

function closeConfirm() {
  if (confirmState.value.loading) return;
  confirmState.value.open = false;
}

async function executeConfirm() {
  if (confirmState.value.loading) return;
  confirmState.value.loading = true;
  try {
    if (confirmState.value.type === 'delete-session' && confirmState.value.payload) {
      await chatStore.deleteSession(confirmState.value.payload);
    } else if (confirmState.value.type === 'logout') {
      await authStore.logout();
      chatStore.reset();
      router.replace({ name: 'login' });
    }
  } finally {
    confirmState.value.loading = false;
    confirmState.value.open = false;
  }
}

function scheduleNextSync(delay = 3500) {
  if (pollTimer) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (unmounted) return;
  pollTimer = window.setTimeout(async () => {
    if (document.visibilityState === 'visible' && !chatStore.sending) {
      await chatStore.syncNow({ silent: true });
    }
    scheduleNextSync(3500);
  }, delay);
}

function runSilentSync() {
  if (document.visibilityState === 'visible' && !chatStore.sending) {
    chatStore.syncNow({ silent: true });
  }
}

onMounted(async () => {
  unmounted = false;
  await authStore.fetchMe();
  await Promise.all([chatStore.fetchSessions(), chatStore.fetchModels()]);
  scrollToBottom(true);

  document.addEventListener('visibilitychange', runSilentSync);
  window.addEventListener('focus', runSilentSync);
  scheduleNextSync(3500);
});

onUnmounted(() => {
  unmounted = true;
  document.removeEventListener('visibilitychange', runSilentSync);
  window.removeEventListener('focus', runSilentSync);
  if (pollTimer) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <div class="chat-layout">
    <SessionSidebar
      :sessions="chatStore.sessions"
      :active-session-id="chatStore.activeSessionId"
      :loading="chatStore.loadingSessions"
      :user="authStore.user"
      :open="sidebarOpen"
      :collapsed="sidebarCollapsed"
      :active-model-label="chatStore.activeModel?.label || 'IBBIEN Lokal'"
      @new-chat="handleNewChat"
      @select-session="handleSelectSession"
      @delete-session="handleDeleteSession"
      @logout="handleLogout"
      @close="sidebarOpen = false"
      @toggle-collapse="handleToggleSidebar"
    />

    <main class="chat-main">
      <header class="chat-topbar">
        <div class="topbar-left">
          <button
            type="button"
            class="topbar-icon-btn"
            :class="{ 'mobile-only-inline': !sidebarCollapsed }"
            title="Buka / Tutup Sidebar"
            aria-label="Buka atau tutup sidebar"
            @click="handleToggleSidebar"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3"></rect>
              <line x1="9" y1="3" x2="9" y2="21"></line>
            </svg>
          </button>
          <h2 class="topbar-title">
            {{ chatStore.activeSession?.title || 'Percakapan Baru' }}
          </h2>
        </div>

        <div class="topbar-right">
          <button
            type="button"
            class="theme-icon-btn"
            :title="theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'"
            :aria-label="theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'"
            @click="toggleTheme"
          >
            <svg v-if="theme === 'dark'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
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
            <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
            </svg>
          </button>
        </div>
      </header>

      <section ref="scrollContainer" class="messages-scroll">
        <div class="messages-inner">
          <div v-if="chatStore.loadingMessages" class="loading-state">
            Memuat riwayat percakapan...
          </div>

          <div v-else-if="chatStore.messages.length === 0 && !chatStore.sending" class="empty-state">
            <img src="/ibbien-icon.png" alt="IBBIEN AI" class="brand-icon-img brand-icon-xl" />
            <h2>Halo, saya IBBIEN AI</h2>
            <p>Tanyakan apa saja. Mulai percakapan baru di bawah.</p>
            <div class="quick-prompts">
              <button
                v-for="prompt in quickPrompts"
                :key="prompt"
                type="button"
                class="quick-prompt-btn"
                @click="handleSend(prompt)"
              >
                {{ prompt }}
              </button>
            </div>
          </div>

          <template v-else>
            <ChatBubble
              v-for="message in chatStore.messages"
              :key="message.id"
              :message="message"
              :models="chatStore.models"
            />
          </template>
        </div>
      </section>

      <div v-if="chatStore.quotaExceeded" class="quota-banner-wrap">
        <div class="quota-banner" role="alert">
          <span class="quota-banner-text">{{ chatStore.quotaExceeded.message }}</span>
          <div class="quota-banner-actions">
            <button
              type="button"
              class="btn btn-gradient btn-sm"
              @click="chatStore.setSelectedModel('local')"
            >
              Pindah ke IBBIEN Lokal
            </button>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              @click="chatStore.clearQuotaNotice()"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>

      <ChatInput
        ref="chatInputRef"
        :sending="chatStore.sending"
        :error="chatStore.error"
        :models="chatStore.models"
        :selected-model="chatStore.selectedModel"
        @send="handleSend"
        @stop="chatStore.stopStreaming()"
        @update:selected-model="chatStore.setSelectedModel"
      />
    </main>

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.title"
      :message="confirmState.message"
      :confirm-text="confirmState.confirmText"
      :danger="confirmState.danger"
      :loading="confirmState.loading"
      @confirm="executeConfirm"
      @cancel="closeConfirm"
    />
  </div>
</template>
