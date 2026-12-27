<script setup>
import { nextTick, ref } from 'vue';
import ModelSelector from './ModelSelector.vue';

const props = defineProps({
  disabled: {
    type: Boolean,
    default: false,
  },
  sending: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
  models: {
    type: Array,
    default: () => [],
  },
  selectedModel: {
    type: String,
    default: 'local',
  },
});

const emit = defineEmits(['send', 'stop', 'update:selectedModel']);

const draft = ref('');
const textareaRef = ref(null);

function autoResize() {
  const el = textareaRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}

function focus() {
  nextTick(() => {
    textareaRef.value?.focus();
  });
}

defineExpose({ focus });

async function submit() {
  const text = draft.value.trim();
  if (!text || props.disabled || props.sending) return;
  draft.value = '';
  await nextTick();
  autoResize();
  emit('send', text);
}

function handleKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <footer class="composer-wrap">
    <div class="composer-inner">
      <div v-if="error" class="alert-error composer-error" role="alert">
        {{ error }}
      </div>

      <form class="composer-box-card" @submit.prevent="submit">
        <textarea
          ref="textareaRef"
          v-model="draft"
          rows="1"
          class="composer-textarea"
          placeholder="Tanyakan sesuatu ke IBBIEN AI..."
          :disabled="disabled"
          @input="autoResize"
          @keydown="handleKeydown"
        ></textarea>

        <div class="composer-actions-row">
          <ModelSelector
            :models="models"
            :model-value="selectedModel"
            :disabled="sending"
            :drop-up="true"
            @update:model-value="emit('update:selectedModel', $event)"
          />

          <button
            v-if="sending"
            type="button"
            class="composer-stop-circle"
            title="Hentikan jawaban AI"
            aria-label="Hentikan jawaban AI"
            @click="emit('stop')"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <rect x="4" y="4" width="16" height="16" rx="3"></rect>
            </svg>
          </button>

          <button
            v-else
            type="submit"
            class="composer-send-circle"
            title="Kirim pesan"
            aria-label="Kirim pesan"
            :disabled="disabled || !draft.trim()"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="19" x2="12" y2="5"></line>
              <polyline points="5 12 12 5 19 12"></polyline>
            </svg>
          </button>
        </div>
      </form>

      <p class="composer-hint">
        Tekan <strong>Enter</strong> untuk mengirim, <strong>Shift + Enter</strong> untuk baris baru.
      </p>
    </div>
  </footer>
</template>
