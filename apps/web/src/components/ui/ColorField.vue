<script setup lang="ts">
import { useId } from "vue";

const props = defineProps<{
  modelValue: string;
  label: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const id = useId();

function onHexInput(raw: string): void {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    emit("update:modelValue", trimmed.toLowerCase());
  }
}
</script>

<template>
  <div class="mp-color-field">
    <label :for="id" class="mp-color-field__label">{{ label }}</label>
    <div class="mp-color-field__controls">
      <input
        type="color"
        :value="modelValue"
        class="mp-color-field__swatch"
        :aria-label="`${label} color picker`"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <input
        :id="id"
        type="text"
        :value="modelValue"
        maxlength="7"
        placeholder="#4f46e5"
        class="mp-color-field__hex"
        @change="onHexInput(($event.target as HTMLInputElement).value)"
      />
    </div>
  </div>
</template>

<style scoped>
.mp-color-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.mp-color-field__label {
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--text);
}

.mp-color-field__controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.mp-color-field__swatch {
  width: 2.25rem;
  height: 2rem;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
}

.mp-color-field__hex {
  flex: 1;
  min-width: 0;
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8125rem;
}
</style>
