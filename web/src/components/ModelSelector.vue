<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = defineProps({
  models: {
    type: Array,
    required: true,
  },
  modelValue: {
    type: String,
    default: 'local',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  dropUp: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['update:modelValue']);

const open = ref(false);
const rootRef = ref(null);

const activeModel = computed(
  () => props.models.find((m) => m.key === props.modelValue) || props.models[0]
);

function quotaLabel(model) {
  if (!model || model.daily_limit === null || model.remaining === null) {
    return '∞';
  }
  return `${model.remaining}/${model.daily_limit}`;
}

function isExhausted(model) {
  return model && model.daily_limit !== null && model.remaining !== null && model.remaining <= 0;
}

function toggleDropdown() {
  if (props.disabled) return;
  open.value = !open.value;
}

function selectModel(key) {
  emit('update:modelValue', key);
  open.value = false;
}

function handleOutsideClick(event) {
  if (rootRef.value && !rootRef.value.contains(event.target)) {
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', handleOutsideClick);
});

onUnmounted(() => {
  document.removeEventListener('click', handleOutsideClick);
});
</script>

<template>
  <div ref="rootRef" class="model-selector">
    <button
      type="button"
      class="model-selector-btn"
      :class="{ exhausted: isExhausted(activeModel) }"
      :disabled="disabled"
      @click="toggleDropdown"
    >
      <span class="model-status-dot" :class="{ empty: isExhausted(activeModel) }" aria-hidden="true"></span>
      <span class="model-selector-name">{{ activeModel?.label || 'IBBIEN Lokal' }}</span>
      <span class="quota-pill" :class="{ empty: isExhausted(activeModel) }">
        {{ quotaLabel(activeModel) }}
      </span>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="model-chevron"
        :class="{ open, 'drop-up': dropUp }"
      >
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>

    <div v-if="open" class="model-dropdown" :class="{ 'drop-up': dropUp }" role="listbox">
      <div class="model-dropdown-title">Pilih Model AI</div>
      <button
        v-for="model in models"
        :key="model.key"
        type="button"
        class="model-option"
        :class="{ active: model.key === modelValue, exhausted: isExhausted(model) }"
        @click="selectModel(model.key)"
      >
        <div class="model-option-main">
          <div class="model-option-header">
            <span class="model-status-dot" :class="{ empty: isExhausted(model) }" aria-hidden="true"></span>
            <span class="model-option-name">{{ model.label }}</span>
            <span v-if="model.badge" class="model-option-badge">{{ model.badge }}</span>
          </div>
          <p class="model-option-desc">{{ model.description }}</p>
        </div>
        <div class="model-option-right">
          <span class="quota-pill" :class="{ empty: isExhausted(model) }">
            {{ quotaLabel(model) }}
          </span>
          <span v-if="model.key === modelValue" class="model-check">✓</span>
        </div>
      </button>
    </div>
  </div>
</template>
