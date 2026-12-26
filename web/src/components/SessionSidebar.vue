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

function formatWaktu(isoString) {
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

function handleDelete(session) {
  const confirmed = window.confirm(`Hapus sesi "${session.title}" beserta seluruh pesannya?`);
  if (confirmed) {
    emit('delete-session', session.id);
  }
}
</script>

<template>
  <div class="sidebar-backdrop" :class="{ open }" @click="emit('close')"></div>
  <aside class="sidebar" :class="{ open, collapsed }">
    <div class="sidebar-header">
      <div>
        <h1 class="sidebar-brand-title">IBBIEN AI</h1>
        <p class="sidebar-brand-sub">{{ activeModelLabel }}</p>
      </div>
      <div class="sidebar-header-actions">
        <button
          type="button"
          class="sidebar-icon-btn desktop-only"
          title="Tutup sidebar"
          aria-label="Tutup sidebar"
          @click="emit('toggle-collapse')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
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
      <button type="button" class="btn btn-primary btn-block" @click="emit('new-chat')">
        + Chat Baru
      </button>
    </div>

    <div class="session-list">
      <div v-if="loading && sessions.length === 0" class="session-empty">
        Memuat daftar percakapan...
      </div>
      <div v-else-if="sessions.length === 0" class="session-empty">
        Belum ada percakapan. Klik <strong>Chat Baru</strong> untuk memulai.
      </div>
      <div
        v-for="session in sessions"
        v-else
        :key="session.id"
        class="session-item"
        :class="{ active: session.id === activeSessionId }"
        @click="emit('select-session', session.id)"
      >
        <div class="session-info">
          <p class="session-title">{{ session.title || 'Percakapan Baru' }}</p>
          <p class="session-meta">
            {{ session.messages_count ?? 0 }} pesan · {{ formatWaktu(session.updated_at) }}
          </p>
        </div>
        <button
          type="button"
          class="btn-danger-ghost"
          title="Hapus sesi"
          aria-label="Hapus sesi"
          @click.stop="handleDelete(session)"
        >
          &#128465;
        </button>
      </div>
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
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
          <polyline points="16 17 21 12 16 7"></polyline>
          <line x1="21" y1="12" x2="9" y2="12"></line>
        </svg>
      </button>
    </div>
  </aside>
</template>
