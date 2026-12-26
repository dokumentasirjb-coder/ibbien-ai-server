<script setup>
import { computed } from 'vue';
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
  });
  return DOMPurify.sanitize(String(rawHtml));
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
</script>

<template>
  <div class="bubble-row" :class="isUser ? 'user' : 'assistant'">
    <article class="bubble" :class="isUser ? 'user' : 'assistant'">
      <div class="bubble-role">
        <span>{{ isUser ? 'Anda' : 'IBBIEN AI' }}</span>
        <span v-if="!isUser && modelBadge" class="bubble-model-badge">{{ modelBadge }}</span>
      </div>

      <div v-if="isUser" class="bubble-plain">{{ message.content }}</div>

      <template v-else>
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
      </template>

      <div v-if="tokenLabel || formattedTime" class="bubble-footer">
        <span v-if="tokenLabel" class="token-stats" :title="tokenTooltip">{{ tokenLabel }}</span>
        <span v-if="formattedTime && !isStreaming" class="bubble-time">{{ formattedTime }}</span>
      </div>
    </article>
  </div>
</template>
