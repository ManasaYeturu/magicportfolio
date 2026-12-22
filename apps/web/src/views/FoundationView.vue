<template>
  <main class="page">
    <p class="eyebrow">MAGICPORTFOLIO</p>
    <h1>Foundation ready</h1>
    <p class="description">
      The Vue application and server-rendering pipeline are running.
    </p>
  </main>
</template>

<style scoped>
.page {
  box-sizing: border-box;
  display: grid;
  min-height: 100vh;
  align-content: center;
  justify-items: center;
  padding: 2rem;
  color: #172033;
  background: #f8fafc;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  text-align: center;
}

.eyebrow {
  margin: 0 0 0.75rem;
  color: #4f46e5;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.16em;
}

h1 {
  margin: 0;
  font-size: clamp(2rem, 6vw, 3.5rem);
}

.description {
  max-width: 32rem;
  color: #5b6475;
  line-height: 1.6;
}
</style>
