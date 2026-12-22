<script setup lang="ts">
import { useId } from "vue";

withDefaults(
  defineProps<{
    modelValue: string;
    label: string;
    type?: string;
    placeholder?: string;
    error?: string;
    hint?: string;
    autocomplete?: string;
    required?: boolean;
    disabled?: boolean;
  }>(),
  {
    type: "text",
    placeholder: "",
    error: "",
    hint: "",
    autocomplete: undefined,
    required: false,
    disabled: false,
  }
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const inputId = useId();
</script>

<template>
  <div class="mp-field">
    <label :for="inputId" class="mp-field__label">
      {{ label }}
      <span v-if="required" class="mp-field__req" aria-hidden="true">*</span>
    </label>
    <input
      :id="inputId"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      :required="required"
      :disabled="disabled"
      :aria-invalid="Boolean(error)"
      :class="['mp-field__input', { 'mp-field__input--error': Boolean(error) }]"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <p v-if="error" class="mp-field__error" role="alert">{{ error }}</p>
    <p v-else-if="hint" class="mp-field__hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.mp-field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.mp-field__label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text);
}

.mp-field__req {
  color: var(--danger);
  margin-left: 0.125rem;
}

.mp-field__input {
  width: 100%;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text);
  font-size: 0.9375rem;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.mp-field__input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--focus-ring);
}

.mp-field__input--error {
  border-color: var(--danger);
}

.mp-field__error {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--danger);
}

.mp-field__hint {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--text-muted);
}
</style>
