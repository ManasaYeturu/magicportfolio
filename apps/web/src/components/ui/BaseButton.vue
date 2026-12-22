<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "danger" | "ghost";
    type?: "button" | "submit" | "reset";
    loading?: boolean;
    disabled?: boolean;
    fullWidth?: boolean;
  }>(),
  {
    variant: "primary",
    type: "button",
    loading: false,
    disabled: false,
    fullWidth: false,
  }
);
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    :class="[
      'mp-btn',
      `mp-btn--${variant}`,
      { 'mp-btn--full': fullWidth },
    ]"
  >
    <span v-if="loading" class="mp-btn__spinner" aria-hidden="true" />
    <slot />
  </button>
</template>

<style scoped>
.mp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.625rem 1rem;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25rem;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease,
    opacity 0.15s ease;
}

.mp-btn:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.mp-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.mp-btn--full {
  width: 100%;
}

.mp-btn--primary {
  background: var(--primary);
  color: var(--primary-text);
}

.mp-btn--primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.mp-btn--secondary {
  background: var(--bg-elevated);
  color: var(--text);
  border-color: var(--border);
}

.mp-btn--secondary:hover:not(:disabled) {
  background: var(--surface-subtle);
}

.mp-btn--danger {
  background: var(--danger);
  color: #ffffff;
}

.mp-btn--danger:hover:not(:disabled) {
  background: var(--danger-hover);
}

.mp-btn--ghost {
  background: transparent;
  color: var(--text-muted);
}

.mp-btn--ghost:hover:not(:disabled) {
  background: var(--surface-subtle);
  color: var(--text);
}

.mp-btn__spinner {
  width: 0.9rem;
  height: 0.9rem;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 999px;
  animation: mp-spin 0.65s linear infinite;
}

@keyframes mp-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
