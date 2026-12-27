<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useChatStore } from '../stores/chat';
import { useTheme } from '../composables/useTheme';
import SessionSidebar from '../components/SessionSidebar.vue';
import ChatBubble from '../components/ChatBubble.vue';
import ChatInput from '../components/ChatInput.vue';
import ModelSelector from '../components/ModelSelector.vue';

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
let pollTimer = null;
let unmounted = false;

const quickPrompts = [
  'Jelaskan perbedaan REST API dan GraphQL secara singkat.',
  'Buatkan contoh fungsi rekursif faktorial dalam Python.',
  'Rangkum tips belajar struktur data untuk ujian.',
];

const activeQuotaLabel = computed(() => {
  const m = chatStore.activeModel;
  if (!m || m.daily_limit === null || m.remaining === null) return '∞';
  return `${m.remaining}/${m.daily_limit}`;
});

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

async function handleDeleteSession(id) {
  await chatStore.deleteSession(id);
}

async function handleSend(text) {
  await chatStore.sendMessage(text);
  scrollToBottom();
}

async function handleLogout() {
  await authStore.logout();
  chatStore.reset();
  router.replace({ name: 'login' });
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
          <ModelSelector
            :models="chatStore.models"
            :model-value="chatStore.selectedModel"
            :disabled="chatStore.sending"
            @update:model-value="chatStore.setSelectedModel"
          />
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
            <div class="brand-sparkle-badge brand-sparkle-xl">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2L14.35 9.65L22 12L14.35 14.35L12 22L9.65 14.35L2 12L9.65 9.65L12 2Z"
                  fill="currentColor"
                />
              </svg>
            </div>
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
        :model-label="chatStore.activeModel?.label || 'IBBIEN Lokal'"
        :quota-label="activeQuotaLabel"
        @send="handleSend"
        @stop="chatStore.stopStreaming()"
      />
    </main>
  </div>
</template>
