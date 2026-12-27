<script setup>
import { computed } from 'vue';

const props = defineProps({
  sessions: {
    type: Array,
    required: true,
  },
  activeSessionId: {
    type: Number,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  user: {
    type: Object,
    default: null,
  },
  open: {
    type: Boolean,
    default: false,
  },
  collapsed: {
    type: Boolean,
    default: false,
  },
  activeModelLabel: {
    type: String,
    default: 'IBBIEN Lokal',
  },
});

const emit = defineEmits(['new-chat', 'select-session', 'delete-session', 'logout', 'close', 'toggle-collapse']);

const userInitials = computed(() => {
  const name = (props.user?.name || 'P').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
});

const groupedSessions = computed(() => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;

  const today = [];
  const yesterday = [];
  const earlier = [];

  for (const session of props.sessions) {
    const raw = session.updated_at || session.created_at;
    const ts = raw ? new Date(raw).getTime() : 0;
    if (ts >= todayStart) {
      today.push(session);
    } else if (ts >= yesterdayStart) {
      yesterday.push(session);
    } else {
      earlier.push(session);
    }
  }

  const groups = [];
  if (today.length) groups.push({ label: 'Hari Ini', items: today });
  if (yesterday.length) groups.push({ label: 'Kemarin', items: yesterday });
  if (earlier.length) groups.push({ label: 'Sebelumnya', items: earlier });
  return groups;
});

function handleDelete(session) {
  const confirmed = window.confirm(`Hapus sesi "${session.title || 'Percakapan Baru'}" beserta seluruh pesannya?`);
  if (confirmed) {
    emit('delete-session', session.id);
  }
}
</script>

<template>
  <div class="sidebar-backdrop" :class="{ open }" @click="emit('close')"></div>
  <aside class="sidebar" :class="{ open, collapsed }">
    <div class="sidebar-header">
      <div class="sidebar-brand">
        <div class="brand-sparkle-badge brand-sparkle-sm">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2L14.35 9.65L22 12L14.35 14.35L12 22L9.65 14.35L2 12L9.65 9.65L12 2Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <h1 class="sidebar-brand-title">IBBIEN AI</h1>
      </div>
      <div class="sidebar-header-actions">
        <button
          type="button"
          class="sidebar-icon-btn desktop-only"
          title="Tutup sidebar"
          aria-label="Tutup sidebar"
          @click="emit('toggle-collapse')"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="3"></rect>
            <line x1="9" y1="3" x2="9" y2="21"></line>
          </svg>
        </button>
        <button
          type="button"
          class="sidebar-close-btn"
          aria-label="Tutup panel"
          @click="emit('close')"
        >
          &times;
        </button>
      </div>
    </div>

    <div class="sidebar-actions">
      <button type="button" class="btn-new-chat" @click="emit('new-chat')">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
        <span>Chat Baru</span>
      </button>
    </div>

    <div class="session-list">
      <div v-if="loading && sessions.length === 0" class="session-empty">
        Memuat daftar percakapan...
      </div>
      <div v-else-if="sessions.length === 0" class="session-empty">
        Belum ada percakapan. Klik <strong>Chat Baru</strong> untuk memulai.
      </div>
      <template v-else>
        <div v-for="group in groupedSessions" :key="group.label" class="session-group">
          <div class="session-group-label">{{ group.label }}</div>
          <div
            v-for="session in group.items"
            :key="session.id"
            class="session-item"
            :class="{ active: session.id === activeSessionId }"
            @click="emit('select-session', session.id)"
          >
            <p class="session-title">{{ session.title || 'Percakapan Baru' }}</p>
            <button
              type="button"
              class="session-delete-btn"
              title="Hapus sesi"
              aria-label="Hapus sesi"
              @click.stop="handleDelete(session)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                <path d="M10 11v6"></path>
                <path d="M14 11v6"></path>
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </template>
    </div>

    <div class="sidebar-footer">
      <div class="user-profile">
        <div class="user-avatar">{{ userInitials }}</div>
        <div class="user-summary">
          <p class="user-name">{{ user?.name || 'Pengguna' }}</p>
          <p class="user-email">{{ user?.email || '' }}</p>
        </div>
      </div>
      <button
        type="button"
        class="logout-icon-btn"
        title="Logout"
        aria-label="Logout"
        @click="emit('logout')"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
          <polyline points="16 17 21 12 16 7"></polyline>
          <line x1="21" y1="12" x2="9" y2="12"></line>
        </svg>
      </button>
    </div>
  </aside>
</template>
