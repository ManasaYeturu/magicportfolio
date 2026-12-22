<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: "neutral" | "success" | "warning" | "danger";
  }>(),
  {
    tone: "neutral",
  }
);
</script>

<template>
  <span :class="['mp-badge', `mp-badge--${tone}`]">
    <slot />
  </span>
</template>

<style scoped>
.mp-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.1;
}

.mp-badge--neutral {
  background: var(--surface-subtle);
  color: var(--text-muted);
}

.mp-badge--success {
  background: rgba(22, 163, 74, 0.14);
  color: var(--success);
}

.mp-badge--warning {
  background: rgba(217, 119, 6, 0.14);
  color: var(--warning);
}

.mp-badge--danger {
  background: rgba(220, 38, 38, 0.14);
  color: var(--danger);
}
</style>
