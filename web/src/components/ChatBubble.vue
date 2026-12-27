<script setup>
import { computed, ref } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

const props = defineProps({
  message: {
    type: Object,
    required: true,
  },
  models: {
    type: Array,
    default: () => [],
  },
});

const MODEL_LABELS = {
  local: 'IBBIEN Lokal',
  flash: 'IBBIEN Flash',
  pro: 'IBBIEN Pro',
  haiku: 'Claude Haiku 5.5',
};

const copied = ref(false);
let copiedTimer = null;

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const renderer = new marked.Renderer();
renderer.code = function (token) {
  const codeText = typeof token === 'string' ? token : token?.text || '';
  const langRaw = typeof token === 'string' ? arguments[1] || '' : token?.lang || '';
  const lang = String(langRaw || 'kode').trim().split(/\s+/)[0] || 'kode';
  const safeCode = escapeHtmlAttr(codeText);
  const safeLang = escapeHtmlAttr(lang);
  return `<div class="code-block-wrap"><div class="code-block-bar"><span class="code-lang">${safeLang}</span><button type="button" class="code-copy-btn">Salin</button></div><pre><code>${safeCode}</code></pre></div>`;
};

const isUser = computed(() => props.message.role === 'user');
const isStreaming = computed(() => Boolean(props.message.streaming));

const modelBadge = computed(() => {
  if (isUser.value) return '';
  const key = props.message.model_key || 'local';
  const found = props.models.find((m) => m.key === key);
  return found?.label || MODEL_LABELS[key] || key;
});

const renderedMarkdown = computed(() => {
  const rawHtml = marked.parse(props.message.content || '', {
    breaks: true,
    gfm: true,
    renderer,
  });
  return DOMPurify.sanitize(String(rawHtml), {
    ADD_TAGS: ['button'],
    ADD_ATTR: ['type'],
  });
});

const formattedTime = computed(() => {
  if (!props.message.created_at) return '';
  try {
    return new Date(props.message.created_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
});

const tokenLabel = computed(() => {
  if (isUser.value) return '';
  if (isStreaming.value) {
    const count = props.message.stream_tokens || 0;
    return count > 0 ? `Menghasilkan... ${count} token` : 'Menghasilkan token...';
  }
  const outputTokens = props.message.completion_tokens;
  if (!outputTokens) return '';
  const speed = props.message.tokens_per_second;
  return speed ? `${outputTokens} token · ${speed} tok/s` : `${outputTokens} token`;
});

const tokenTooltip = computed(() => {
  if (isUser.value || isStreaming.value) return '';
  const parts = [];
  if (props.message.prompt_tokens != null) {
    parts.push(`Input: ${props.message.prompt_tokens} token`);
  }
  if (props.message.completion_tokens != null) {
    parts.push(`Output: ${props.message.completion_tokens} token`);
  }
  if (props.message.tokens_per_second != null) {
    parts.push(`Kecepatan: ${props.message.tokens_per_second} token/detik`);
  }
  return parts.join(' | ');
});

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

async function handleCopyAnswer() {
  const ok = await copyText(props.message.content || '');
  if (!ok) return;
  copied.value = true;
  if (copiedTimer) window.clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => {
    copied.value = false;
  }, 1800);
}

async function handleMarkdownClick(event) {
  const btn = event.target.closest('.code-copy-btn');
  if (!btn) return;
  const wrap = btn.closest('.code-block-wrap');
  const codeEl = wrap?.querySelector('pre code');
  if (!codeEl) return;
  const ok = await copyText(codeEl.textContent || '');
  if (!ok) return;
  const original = btn.textContent;
  btn.textContent = '✓ Tersalin';
  btn.classList.add('copied');
  window.setTimeout(() => {
    btn.textContent = original || 'Salin';
    btn.classList.remove('copied');
  }, 1600);
}
</script>

<template>
  <div class="bubble-row" :class="isUser ? 'user' : 'assistant'">
    <article v-if="isUser" class="bubble user">
      <div class="bubble-plain">{{ message.content }}</div>
      <div v-if="formattedTime" class="bubble-user-time">{{ formattedTime }}</div>
    </article>

    <article v-else class="ai-editorial">
      <div class="ai-editorial-header">
        <div class="ai-avatar-sparkle" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2L14.35 9.65L22 12L14.35 14.35L12 22L9.65 14.35L2 12L9.65 9.65L12 2Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <span class="ai-author-name">IBBIEN AI</span>
        <span v-if="modelBadge" class="bubble-model-badge">{{ modelBadge }}</span>
        <span v-if="formattedTime && !isStreaming" class="ai-meta-time">{{ formattedTime }}</span>
      </div>

      <div class="ai-editorial-body" @click="handleMarkdownClick">
        <div v-if="isStreaming && !message.content" class="typing-indicator">
          <span class="typing-dots">
            <span></span>
            <span></span>
            <span></span>
          </span>
          IBBIEN AI sedang memproses...
        </div>
        <div v-else class="bubble-markdown-wrap">
          <div class="bubble-markdown" v-html="renderedMarkdown"></div>
          <span v-if="isStreaming" class="stream-cursor" aria-hidden="true"></span>
        </div>
      </div>

      <div v-if="!isStreaming || tokenLabel" class="ai-editorial-actions">
        <button
          v-if="!isStreaming && message.content"
          type="button"
          class="ai-action-btn"
          :class="{ copied }"
          title="Salin jawaban"
          @click="handleCopyAnswer"
        >
          <svg v-if="copied" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span>{{ copied ? 'Tersalin' : 'Salin' }}</span>
        </button>

        <span v-if="tokenLabel" class="token-stats" :title="tokenTooltip">{{ tokenLabel }}</span>
      </div>
    </article>
  </div>
</template>
