<script setup>
import { nextTick, ref } from 'vue';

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
});

const emit = defineEmits(['send', 'stop']);

const draft = ref('');
const textareaRef = ref(null);

function autoResize() {
  const el = textareaRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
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

      <form class="composer-box" @submit.prevent="submit">
        <textarea
          ref="textareaRef"
          v-model="draft"
          rows="1"
          class="composer-textarea"
          placeholder="Tulis pesan untuk AI..."
          :disabled="disabled"
          @input="autoResize"
          @keydown="handleKeydown"
        ></textarea>

        <button
          v-if="sending"
          type="button"
          class="btn btn-stop"
          title="Hentikan jawaban AI"
          @click="emit('stop')"
        >
          ■ Hentikan
        </button>
        <button v-else type="submit" class="btn btn-primary" :disabled="disabled || !draft.trim()">
          Kirim
        </button>
      </form>
      <p class="composer-hint">
        Tekan <strong>Enter</strong> untuk mengirim, <strong>Shift + Enter</strong> untuk baris baru.
      </p>
    </div>
  </footer>
</template>
