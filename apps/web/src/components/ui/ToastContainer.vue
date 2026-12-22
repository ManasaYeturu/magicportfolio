<script setup lang="ts">
import { useToastStore } from "../../stores/toast";

const toastStore = useToastStore();
</script>

<template>
  <div class="mp-toasts" aria-live="polite" aria-atomic="true">
    <div
      v-for="toast in toastStore.toasts"
      :key="toast.id"
      :class="['mp-toast', `mp-toast--${toast.kind}`]"
      role="status"
    >
      <span>{{ toast.message }}</span>
      <button
        type="button"
        class="mp-toast__close"
        aria-label="Dismiss notification"
        @click="toastStore.dismiss(toast.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>

<style scoped>
.mp-toasts {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 24rem;
}

.mp-toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-md);
  font-size: 0.875rem;
}

.mp-toast--success {
  border-left: 4px solid var(--success);
}

.mp-toast--error {
  border-left: 4px solid var(--danger);
}

.mp-toast--info {
  border-left: 4px solid var(--primary);
}

.mp-toast__close {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 1.125rem;
  cursor: pointer;
  padding: 0 0.25rem;
}
</style>
