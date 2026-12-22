<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import BaseButton from "./BaseButton.vue";

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    cancelLabel?: string;
    loading?: boolean;
    destructive?: boolean;
  }>(),
  {
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
    loading: false,
    destructive: true,
  }
);

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape" && props.open && !props.loading) {
    emit("cancel");
  }
}

onMounted(() => {
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKeyDown);
  }
});

onBeforeUnmount(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onKeyDown);
  }
});
</script>

<template>
  <div v-if="open" class="mp-modal-backdrop" @click.self="!loading && emit('cancel')">
    <div
      class="mp-modal"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
    >
      <h2 class="mp-modal__title">{{ title }}</h2>
      <p class="mp-modal__desc">{{ description }}</p>
      <div class="mp-modal__actions">
        <BaseButton
          variant="secondary"
          :disabled="loading"
          @click="emit('cancel')"
        >
          {{ cancelLabel }}
        </BaseButton>
        <BaseButton
          :variant="destructive ? 'danger' : 'primary'"
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(15, 23, 42, 0.55);
}

.mp-modal {
  width: 100%;
  max-width: 26rem;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 1.5rem;
}

.mp-modal__title {
  margin: 0 0 0.5rem;
  font-size: 1.125rem;
}

.mp-modal__desc {
  margin: 0 0 1.25rem;
  color: var(--text-muted);
  font-size: 0.9375rem;
}

.mp-modal__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
}
</style>
