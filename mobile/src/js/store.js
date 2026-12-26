import { createStore } from 'framework7';
import {
  apiRequest,
  apiStreamRequest,
  getSelectedModel,
  getUser,
  setSelectedModel as persistSelectedModel,
} from './function.js';

const DEFAULT_MODELS = [
  { key: 'local', label: 'IBBIEN Lokal', badge: 'Lokal', daily_limit: null, used_today: 0, remaining: null },
  { key: 'flash', label: 'IBBIEN Flash', badge: 'Cepat', daily_limit: 30, used_today: 0, remaining: 30 },
  { key: 'pro', label: 'IBBIEN Pro', badge: 'Cerdas', daily_limit: 10, used_today: 0, remaining: 10 },
  { key: 'haiku', label: 'Claude Haiku 5.5', badge: 'Ringkas', daily_limit: 10, used_today: 0, remaining: 10 },
];

let activeAbortController = null;

const store = createStore({
  state: {
    user: getUser(),
    sessions: [],
    activeSessionId: null,
    activeSessionTitle: 'Percakapan Baru',
    messages: [],
    models: DEFAULT_MODELS.map((m) => ({ ...m })),
    selectedModel: getSelectedModel(),
    loadingSessions: false,
    loadingMessages: false,
    sending: false,
    syncing: false,
    error: '',
  },

  getters: {
    user({ state }) {
      return state.user;
    },
    sessions({ state }) {
      return state.sessions;
    },
    activeSessionId({ state }) {
      return state.activeSessionId;
    },
    activeSessionTitle({ state }) {
      return state.activeSessionTitle;
    },
    messages({ state }) {
      return state.messages;
    },
    models({ state }) {
      return state.models;
    },
    selectedModel({ state }) {
      return state.selectedModel;
    },
    loadingSessions({ state }) {
      return state.loadingSessions;
    },
    loadingMessages({ state }) {
      return state.loadingMessages;
    },
    sending({ state }) {
      return state.sending;
    },
    error({ state }) {
      return state.error;
    },
  },

  actions: {
    setUser({ state }, user) {
      state.user = user || null;
    },

    stopStreaming() {
      if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
      }
    },

    startNewChat({ state, dispatch }) {
      dispatch('stopStreaming');
      state.activeSessionId = null;
      state.activeSessionTitle = 'Percakapan Baru';
      state.messages = [];
      state.loadingMessages = false;
      state.sending = false;
      state.error = '';
    },

    setSelectedModel({ state }, modelKey) {
      const saved = persistSelectedModel(modelKey);
      state.selectedModel = saved;
      state.error = '';
    },

    applyUsageUpdate({ state }, usage) {
      if (!usage || !usage.model_key) return;
      state.models = state.models.map((m) => {
        if (m.key !== usage.model_key) return m;
        return {
          ...m,
          used_today: typeof usage.used_today === 'number' ? usage.used_today : m.used_today,
          remaining: usage.remaining !== undefined ? usage.remaining : m.remaining,
          daily_limit: usage.daily_limit !== undefined ? usage.daily_limit : m.daily_limit,
        };
      });
    },

    async loadModels({ state }) {
      try {
        const res = await apiRequest('/models', { timeout: 15000 });
        if (Array.isArray(res?.data) && res.data.length > 0) {
          state.models = res.data;
          if (!state.models.some((m) => m.key === state.selectedModel)) {
            state.selectedModel = persistSelectedModel('local');
          }
        }
      } catch {
        // Pertahankan daftar model default bila offline
      }
    },

    reset({ state, dispatch }) {
      dispatch('stopStreaming');
      state.user = null;
      state.sessions = [];
      state.activeSessionId = null;
      state.activeSessionTitle = 'Percakapan Baru';
      state.messages = [];
      state.models = DEFAULT_MODELS.map((m) => ({ ...m }));
      state.loadingSessions = false;
      state.loadingMessages = false;
      state.sending = false;
      state.syncing = false;
      state.error = '';
    },

    async loadSessions({ state, dispatch }, { silent = false } = {}) {
      if (!silent) state.loadingSessions = true;
      state.error = '';
      try {
        const res = await apiRequest('/sessions');
        const list = Array.isArray(res?.data) ? res.data : [];

        const changed =
          list.length !== state.sessions.length ||
          list.some((item, idx) => {
            const prev = state.sessions[idx];
            return (
              !prev ||
              prev.id !== item.id ||
              prev.title !== item.title ||
              prev.messages_count !== item.messages_count ||
              prev.updated_at !== item.updated_at
            );
          });

        if (changed) {
          state.sessions = list;
        }

        if (state.activeSessionId) {
          const current = list.find((item) => item.id === state.activeSessionId);
          if (current) {
            if (state.activeSessionTitle !== (current.title || 'Percakapan Baru')) {
              state.activeSessionTitle = current.title || 'Percakapan Baru';
            }
          } else {
            state.activeSessionId = null;
            state.activeSessionTitle = 'Percakapan Baru';
            state.messages = [];
          }
        }

        if (!state.activeSessionId && list.length > 0 && !silent) {
          await dispatch('loadMessages', { sessionId: list[0].id });
        }

        return list;
      } catch (err) {
        if (!silent) state.error = err.message;
        throw err;
      } finally {
        if (!silent) state.loadingSessions = false;
      }
    },

    async loadMessages({ state }, { sessionId, silent = false } = {}) {
      if (!sessionId) return [];
      state.activeSessionId = sessionId;
      if (!silent) state.loadingMessages = true;
      state.error = '';

      try {
        const res = await apiRequest(`/sessions/${sessionId}/messages`);
        const nextMessages = Array.isArray(res?.data) ? res.data : [];
        if (state.activeSessionId === sessionId) {
          const prevLast = state.messages[state.messages.length - 1];
          const nextLast = nextMessages[nextMessages.length - 1];
          const changed =
            nextMessages.length !== state.messages.length ||
            prevLast?.id !== nextLast?.id ||
            prevLast?.content !== nextLast?.content;

          if (!silent || changed) {
            state.messages = nextMessages;
          }

          if (res?.session) {
            const nextTitle = res.session.title || 'Percakapan Baru';
            if (state.activeSessionTitle !== nextTitle) {
              state.activeSessionTitle = nextTitle;
            }
            const existing = state.sessions.find((item) => item.id === res.session.id);
            if (
              existing &&
              (existing.title !== res.session.title ||
                existing.messages_count !== res.session.messages_count ||
                existing.updated_at !== res.session.updated_at)
            ) {
              state.sessions = state.sessions.map((item) =>
                item.id === res.session.id ? res.session : item
              );
            }
          }
        }
        return state.messages;
      } catch (err) {
        if (!silent) state.error = err.message;
        throw err;
      } finally {
        if (!silent) state.loadingMessages = false;
      }
    },

    async createSession({ state }, title = '') {
      state.error = '';
      const body = title && title.trim() ? { title: title.trim() } : {};
      const res = await apiRequest('/sessions', { method: 'POST', body });
      const created = res?.data;
      if (created) {
        state.sessions = [created, ...state.sessions.filter((item) => item.id !== created.id)];
        state.activeSessionId = created.id;
        state.activeSessionTitle = created.title || 'Percakapan Baru';
        state.messages = [];
      }
      return created;
    },

    async deleteSession({ state, dispatch }, sessionId) {
      state.error = '';
      await apiRequest(`/sessions/${sessionId}`, { method: 'DELETE' });
      state.sessions = state.sessions.filter((item) => item.id !== sessionId);
      if (state.activeSessionId === sessionId) {
        state.activeSessionId = null;
        state.activeSessionTitle = 'Percakapan Baru';
        state.messages = [];
        if (state.sessions.length > 0) {
          await dispatch('loadMessages', { sessionId: state.sessions[0].id });
        }
      }
    },

    async sendMessage({ state, dispatch }, rawText) {
      const text = String(rawText || '').trim();
      if (!text || state.sending) return null;

      state.error = '';
      state.sending = true;

      let sessionId = state.activeSessionId;
      if (!sessionId) {
        try {
          const created = await dispatch('createSession');
          if (!created) {
            state.sending = false;
            return null;
          }
          sessionId = created.id;
        } catch (err) {
          state.sending = false;
          state.error = err.message;
          throw err;
        }
      }

      const modelKey = state.selectedModel || 'local';
      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}`;
      const optimisticUser = {
        id: tempUserId,
        session_id: sessionId,
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
      };
      const streamingAssistant = {
        id: tempAssistantId,
        session_id: sessionId,
        role: 'assistant',
        model_key: modelKey,
        content: '',
        streaming: true,
        stream_tokens: 0,
        created_at: new Date().toISOString(),
      };
      state.messages = [...state.messages, optimisticUser, streamingAssistant];

      let streamCompleted = false;
      let finalResult = null;
      const controller = new AbortController();
      activeAbortController = controller;

      try {
        await apiStreamRequest(`/sessions/${sessionId}/chat/stream`, {
          body: { message: text, model: modelKey },
          signal: controller.signal,
          onEvent: (evt) => {
            if (!evt || typeof evt !== 'object') return;

            if (evt.type === 'user_message' && evt.user_message) {
              state.messages = state.messages.map((msg) =>
                msg.id === tempUserId ? evt.user_message : msg
              );
              return;
            }

            if (evt.type === 'token' && typeof evt.token === 'string') {
              const idx = state.messages.findIndex((msg) => msg.id === tempAssistantId);
              if (idx !== -1) {
                const current = state.messages[idx];
                const next = [...state.messages];
                next[idx] = {
                  ...current,
                  content: (current.content || '') + evt.token,
                  stream_tokens: typeof evt.count === 'number' ? evt.count : (current.stream_tokens || 0) + 1,
                  streaming: true,
                };
                state.messages = next;
              }
              return;
            }

            if (evt.type === 'error') {
              throw new Error(evt.message || 'Gagal menerima respons dari server AI.');
            }

            if (evt.type === 'done') {
              streamCompleted = true;
              finalResult = evt;
              const next = state.messages.filter(
                (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId
              );
              if (evt.user_message && !next.some((msg) => msg.id === evt.user_message.id)) {
                next.push(evt.user_message);
              }
              if (evt.assistant_message) {
                next.push(evt.assistant_message);
              }
              state.messages = next;

              if (evt.session) {
                state.activeSessionTitle = evt.session.title || 'Percakapan Baru';
                state.sessions = [
                  evt.session,
                  ...state.sessions.filter((item) => item.id !== evt.session.id),
                ];
              }
              if (evt.usage) {
                dispatch('applyUsageUpdate', evt.usage);
              }
            }
          },
        });

        if (!streamCompleted) {
          throw new Error('Koneksi streaming terputus sebelum jawaban selesai.');
        }

        return finalResult;
      } catch (err) {
        if (err?.name === 'AbortError') {
          state.messages = state.messages
            .filter((msg) => !(msg.id === tempAssistantId && !msg.content))
            .map((msg) => (msg.id === tempAssistantId ? { ...msg, streaming: false } : msg));
          window.setTimeout(() => {
            if (!state.sending) {
              dispatch('syncAll').catch(() => {});
            }
          }, 400);
          return null;
        }
        state.messages = state.messages.filter(
          (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId
        );
        if (err?.status === 429 && err?.code === 'QUOTA_EXCEEDED') {
          dispatch('applyUsageUpdate', { model_key: modelKey, remaining: 0 });
        }
        state.error = err.message;
        throw err;
      } finally {
        if (activeAbortController === controller) {
          activeAbortController = null;
        }
        state.sending = false;
      }
    },

    async syncAll({ state, dispatch }) {
      if (state.sending || state.syncing) return;
      state.syncing = true;
      try {
        await dispatch('loadSessions', { silent: true });
        if (state.activeSessionId) {
          await dispatch('loadMessages', { sessionId: state.activeSessionId, silent: true });
        }
      } finally {
        state.syncing = false;
      }
    },
  },
});

export default store;
