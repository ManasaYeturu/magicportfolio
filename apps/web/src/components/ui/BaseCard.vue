<template>
  <section class="mp-card">
    <slot />
  </section>
</template>

<style scoped>
.mp-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  padding: 1.5rem;
}
</style>
