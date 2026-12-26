import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import api, { API_BASE_URL, TOKEN_KEY, triggerUnauthorized } from '../api/axios';

const SELECTED_MODEL_KEY = 'ibbien_ai_selected_model';

const DEFAULT_MODELS = [
  {
    key: 'local',
    label: 'IBBIEN Lokal',
    provider: 'ollama',
    model_id: 'qwen2.5:1.5b',
    badge: 'Lokal',
    description: 'Server AI lokal self-hosted, tanpa batas harian.',
    daily_limit: null,
    used_today: 0,
    remaining: null,
  },
  {
    key: 'flash',
    label: 'IBBIEN Flash',
    provider: 'openai_compatible',
    model_id: 'qwen3.7-flash',
    badge: 'Cepat',
    description: 'Respons cepat untuk kebutuhan harian.',
    daily_limit: 30,
    used_today: 0,
    remaining: 30,
  },
  {
    key: 'pro',
    label: 'IBBIEN Pro',
    provider: 'openai_compatible',
    model_id: 'qwen4-35b-a3b',
    badge: 'Cerdas',
    description: 'Penalaran mendalam untuk tugas kompleks.',
    daily_limit: 10,
    used_today: 0,
    remaining: 10,
  },
  {
    key: 'haiku',
    label: 'Claude Haiku 5.5',
    provider: 'openai_compatible',
    model_id: 'claude-haiku-5-5',
    badge: 'Ringkas',
    description: 'Cepat, rapi, dan akurat untuk coding & tulisan.',
    daily_limit: 10,
    used_today: 0,
    remaining: 10,
  },
];

function readStoredModel() {
  try {
    const saved = localStorage.getItem(SELECTED_MODEL_KEY);
    if (saved && DEFAULT_MODELS.some((m) => m.key === saved)) {
      return saved;
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
  return 'local';
}

export const useChatStore = defineStore('chat', () => {
  const sessions = ref([]);
  const activeSessionId = ref(null);
  const messages = ref([]);
  const models = ref(DEFAULT_MODELS.map((m) => ({ ...m })));
  const selectedModel = ref(readStoredModel());
  const quotaExceeded = ref(null);
  const loadingSessions = ref(false);
  const loadingMessages = ref(false);
  const sending = ref(false);
  const syncing = ref(false);
  const error = ref('');
  const lastSyncedAt = ref(null);
  let activeAbortController = null;

  const activeSession = computed(
    () => sessions.value.find((item) => item.id === activeSessionId.value) || null
  );

  const activeModel = computed(
    () => models.value.find((item) => item.key === selectedModel.value) || models.value[0]
  );

  function setSelectedModel(modelKey) {
    if (!models.value.some((m) => m.key === modelKey)) return;
    selectedModel.value = modelKey;
    quotaExceeded.value = null;
    error.value = '';
    try {
      localStorage.setItem(SELECTED_MODEL_KEY, modelKey);
    } catch {
      // Abaikan jika localStorage tidak tersedia
    }
  }

  function clearQuotaNotice() {
    quotaExceeded.value = null;
  }

  function applyUsageUpdate(usage) {
    if (!usage || !usage.model_key) return;
    models.value = models.value.map((model) => {
      if (model.key !== usage.model_key) return model;
      return {
        ...model,
        used_today: typeof usage.used_today === 'number' ? usage.used_today : model.used_today,
        remaining: usage.remaining !== undefined ? usage.remaining : model.remaining,
        daily_limit: usage.daily_limit !== undefined ? usage.daily_limit : model.daily_limit,
      };
    });
  }

  async function fetchModels() {
    try {
      const { data } = await api.get('/models');
      if (Array.isArray(data?.data) && data.data.length > 0) {
        models.value = data.data;
        if (!models.value.some((m) => m.key === selectedModel.value)) {
          setSelectedModel('local');
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  function upsertSessionToTop(session) {
    if (!session) return;
    const filtered = sessions.value.filter((item) => item.id !== session.id);
    sessions.value = [session, ...filtered];
  }

  function extractError(err, fallback) {
    if (err.code === 'ECONNABORTED') {
      return 'Permintaan ke server AI melewati batas waktu. Silakan coba lagi.';
    }
    return err.response?.data?.message || fallback;
  }

  function sessionsChanged(nextList) {
    if (nextList.length !== sessions.value.length) return true;
    for (let i = 0; i < nextList.length; i += 1) {
      const a = sessions.value[i];
      const b = nextList[i];
      if (
        a.id !== b.id ||
        a.title !== b.title ||
        a.messages_count !== b.messages_count ||
        a.updated_at !== b.updated_at
      ) {
        return true;
      }
    }
    return false;
  }

  function messagesChanged(nextList) {
    if (nextList.length !== messages.value.length) return true;
    if (nextList.length === 0) return false;
    const prevLast = messages.value[messages.value.length - 1];
    const nextLast = nextList[nextList.length - 1];
    return (
      prevLast.id !== nextLast.id ||
      prevLast.content !== nextLast.content
    );
  }

  async function fetchSessions({ silent = false } = {}) {
    if (!silent) {
      loadingSessions.value = true;
    }
    try {
      const { data } = await api.get('/sessions');
      const nextList = Array.isArray(data.data) ? data.data : [];
      if (sessionsChanged(nextList)) {
        sessions.value = nextList;
      }
      lastSyncedAt.value = new Date();

      if (
        activeSessionId.value &&
        !nextList.some((item) => item.id === activeSessionId.value)
      ) {
        activeSessionId.value = null;
        messages.value = [];
      }

      if (!activeSessionId.value && nextList.length > 0 && !silent) {
        await selectSession(nextList[0].id);
      }

      return true;
    } catch (err) {
      if (!silent) {
        error.value = extractError(err, 'Gagal memuat daftar percakapan.');
      }
      return false;
    } finally {
      if (!silent) {
        loadingSessions.value = false;
      }
    }
  }

  function stopStreaming() {
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  }

  function startNewChat() {
    stopStreaming();
    activeSessionId.value = null;
    messages.value = [];
    loadingMessages.value = false;
    sending.value = false;
    error.value = '';
  }

  async function selectSession(id, { silent = false } = {}) {
    if (!id) return false;
    if (!silent && sending.value) {
      stopStreaming();
    }
    activeSessionId.value = id;

    if (!silent) {
      loadingMessages.value = true;
      error.value = '';
    }

    try {
      const { data } = await api.get(`/sessions/${id}/messages`);
      const nextMessages = Array.isArray(data.data) ? data.data : [];
      if (activeSessionId.value === id && (!silent || messagesChanged(nextMessages))) {
        messages.value = nextMessages;
      }
      if (data.session) {
        const existing = sessions.value.find((item) => item.id === data.session.id);
        if (
          existing &&
          (existing.title !== data.session.title ||
            existing.messages_count !== data.session.messages_count ||
            existing.updated_at !== data.session.updated_at)
        ) {
          sessions.value = sessions.value.map((item) =>
            item.id === data.session.id ? data.session : item
          );
        }
      }
      lastSyncedAt.value = new Date();
      return true;
    } catch (err) {
      if (!silent) {
        error.value = extractError(err, 'Gagal memuat isi percakapan.');
      }
      return false;
    } finally {
      if (!silent) {
        loadingMessages.value = false;
      }
    }
  }

  async function createSession(title = '') {
    error.value = '';
    try {
      const payload = title.trim() ? { title: title.trim() } : {};
      const { data } = await api.post('/sessions', payload);
      const newSession = data.data;
      upsertSessionToTop(newSession);
      activeSessionId.value = newSession.id;
      messages.value = [];
      lastSyncedAt.value = new Date();
      return newSession;
    } catch (err) {
      error.value = extractError(err, 'Gagal membuat sesi percakapan baru.');
      return null;
    }
  }

  async function deleteSession(id) {
    error.value = '';
    try {
      await api.delete(`/sessions/${id}`);
      sessions.value = sessions.value.filter((item) => item.id !== id);
      if (activeSessionId.value === id) {
        activeSessionId.value = null;
        messages.value = [];
        if (sessions.value.length > 0) {
          await selectSession(sessions.value[0].id);
        }
      }
      lastSyncedAt.value = new Date();
      return true;
    } catch (err) {
      error.value = extractError(err, 'Gagal menghapus sesi percakapan.');
      return false;
    }
  }

  async function sendMessage(rawText) {
    const text = rawText.trim();
    if (!text || sending.value) return false;

    error.value = '';
    quotaExceeded.value = null;
    sending.value = true;
    const modelKey = selectedModel.value || 'local';

    let sessionId = activeSessionId.value;
    if (!sessionId) {
      const created = await createSession();
      if (!created) {
        sending.value = false;
        return false;
      }
      sessionId = created.id;
    }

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

    messages.value = [...messages.value, optimisticUser, streamingAssistant];

    const controller = new AbortController();
    activeAbortController = controller;

    try {
      const token = localStorage.getItem(TOKEN_KEY) || '';
      const response = await fetch(`${API_BASE_URL}/sessions/${sessionId}/chat/stream`, {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ message: text, model: modelKey }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        triggerUnauthorized();
        throw new Error('Sesi login telah berakhir. Silakan masuk kembali.');
      }

      if (!response.ok) {
        let errMessage = 'Gagal mengirim pesan ke server AI.';
        let errCode = null;
        try {
          const errData = await response.json();
          if (errData?.message) errMessage = errData.message;
          if (errData?.code) errCode = errData.code;
        } catch {
          // Abaikan error parsing body non-JSON
        }
        if (response.status === 429 && errCode === 'QUOTA_EXCEEDED') {
          quotaExceeded.value = {
            model: modelKey,
            message: errMessage,
          };
          applyUsageUpdate({
            model_key: modelKey,
            remaining: 0,
          });
          messages.value = messages.value.filter(
            (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId
          );
          return false;
        }
        throw new Error(errMessage);
      }

      if (!response.body) {
        throw new Error('Browser tidak mendukung streaming respons.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let streamCompleted = false;

      const handleEvent = (evt) => {
        if (!evt || typeof evt !== 'object') return;

        if (evt.type === 'user_message' && evt.user_message) {
          if (activeSessionId.value === sessionId) {
            messages.value = messages.value.map((msg) =>
              msg.id === tempUserId ? evt.user_message : msg
            );
          }
          return;
        }

        if (evt.type === 'token' && typeof evt.token === 'string') {
          if (activeSessionId.value === sessionId) {
            const idx = messages.value.findIndex((msg) => msg.id === tempAssistantId);
            if (idx !== -1) {
              const current = messages.value[idx];
              const next = [...messages.value];
              next[idx] = {
                ...current,
                content: (current.content || '') + evt.token,
                stream_tokens: typeof evt.count === 'number' ? evt.count : (current.stream_tokens || 0) + 1,
                streaming: true,
              };
              messages.value = next;
            }
          }
          return;
        }

        if (evt.type === 'error') {
          throw new Error(evt.message || 'Gagal menerima respons dari server AI.');
        }

        if (evt.type === 'done') {
          streamCompleted = true;
          if (activeSessionId.value === sessionId) {
            const next = messages.value.filter((msg) => msg.id !== tempUserId && msg.id !== tempAssistantId);
            if (evt.user_message && !next.some((msg) => msg.id === evt.user_message.id)) {
              next.push(evt.user_message);
            }
            if (evt.assistant_message) {
              next.push(evt.assistant_message);
            }
            messages.value = next;
          }
          if (evt.session) {
            upsertSessionToTop(evt.session);
          }
          if (evt.usage) {
            applyUsageUpdate(evt.usage);
          }
          lastSyncedAt.value = new Date();
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonText = line.slice(5).trim();
          if (!jsonText) continue;
          let evt = null;
          try {
            evt = JSON.parse(jsonText);
          } catch {
            continue;
          }
          handleEvent(evt);
        }
      }

      const trailing = buffer.trim();
      if (trailing.startsWith('data:')) {
        const jsonText = trailing.slice(5).trim();
        if (jsonText) {
          try {
            handleEvent(JSON.parse(jsonText));
          } catch {
            // Abaikan potongan akhir yang tidak lengkap
          }
        }
      }

      if (!streamCompleted) {
        throw new Error('Koneksi streaming terputus sebelum jawaban selesai.');
      }

      return true;
    } catch (err) {
      if (err?.name === 'AbortError') {
        messages.value = messages.value
          .filter((msg) => !(msg.id === tempAssistantId && !msg.content))
          .map((msg) => (msg.id === tempAssistantId ? { ...msg, streaming: false } : msg));
        window.setTimeout(() => {
          if (!sending.value) {
            syncNow({ silent: true });
          }
        }, 400);
        return true;
      }
      messages.value = messages.value.filter(
        (msg) => msg.id !== tempUserId && msg.id !== tempAssistantId
      );
      error.value = err?.message || 'Gagal mengirim pesan ke server AI.';
      return false;
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      sending.value = false;
    }
  }

  async function syncNow({ silent = false } = {}) {
    if (sending.value || syncing.value) return;
    syncing.value = true;
    try {
      await fetchSessions({ silent: true });
      if (activeSessionId.value) {
        await selectSession(activeSessionId.value, { silent: true });
      }
      lastSyncedAt.value = new Date();
    } catch (err) {
      if (!silent) {
        error.value = extractError(err, 'Gagal menyinkronkan percakapan.');
      }
    } finally {
      syncing.value = false;
    }
  }

  function reset() {
    stopStreaming();
    sessions.value = [];
    activeSessionId.value = null;
    messages.value = [];
    models.value = DEFAULT_MODELS.map((m) => ({ ...m }));
    quotaExceeded.value = null;
    loadingSessions.value = false;
    loadingMessages.value = false;
    sending.value = false;
    syncing.value = false;
    error.value = '';
    lastSyncedAt.value = null;
  }

  return {
    sessions,
    activeSessionId,
    activeSession,
    messages,
    models,
    selectedModel,
    activeModel,
    quotaExceeded,
    loadingSessions,
    loadingMessages,
    sending,
    syncing,
    error,
    lastSyncedAt,
    fetchModels,
    setSelectedModel,
    clearQuotaNotice,
    applyUsageUpdate,
    fetchSessions,
    selectSession,
    startNewChat,
    stopStreaming,
    createSession,
    deleteSession,
    sendMessage,
    syncNow,
    reset,
  };
});
