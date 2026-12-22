<script setup lang="ts">
import { useRouter } from "vue-router";
import { useAuthStore } from "../../stores/auth";
import { useThemeStore } from "../../stores/theme";
import { useToastStore } from "../../stores/toast";
import BaseButton from "../ui/BaseButton.vue";

const router = useRouter();
const authStore = useAuthStore();
const themeStore = useThemeStore();
const toastStore = useToastStore();

async function handleLogout(): Promise<void> {
  await authStore.logout();
  toastStore.push("info", "You have been logged out.");
  await router.push("/login");
}
</script>

<template>
  <div class="mp-shell">
    <header class="mp-nav">
      <div class="mp-nav__inner">
        <RouterLink to="/dashboard" class="mp-brand">
          MagicPortfolio
        </RouterLink>

        <nav class="mp-nav__links" aria-label="Primary navigation">
          <RouterLink
            v-if="authStore.isAuthenticated"
            to="/dashboard"
            class="mp-nav__link"
          >
            Dashboard
          </RouterLink>
          <RouterLink
            v-if="authStore.isAuthenticated"
            to="/settings/sessions"
            class="mp-nav__link"
          >
            Sessions
          </RouterLink>
        </nav>

        <div class="mp-nav__actions">
          <BaseButton
            variant="ghost"
            :aria-label="`Switch to ${themeStore.theme === 'light' ? 'dark' : 'light'} theme`"
            @click="themeStore.toggleTheme()"
          >
            {{ themeStore.theme === "light" ? "Dark" : "Light" }}
          </BaseButton>
          <BaseButton
            v-if="authStore.isAuthenticated"
            variant="secondary"
            :loading="authStore.loading"
            @click="handleLogout"
          >
            Log out
          </BaseButton>
        </div>
      </div>
    </header>

    <main class="mp-main">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.mp-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.mp-nav {
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border);
}

.mp-nav__inner {
  max-width: 68rem;
  margin: 0 auto;
  padding: 0.75rem 1.25rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-brand {
  font-weight: 700;
  font-size: 1.0625rem;
  color: var(--text);
  letter-spacing: -0.01em;
}

.mp-brand:hover {
  text-decoration: none;
}

.mp-nav__links {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.mp-nav__link {
  color: var(--text-muted);
  font-size: 0.9rem;
  font-weight: 500;
}

.mp-nav__link.router-link-active {
  color: var(--primary);
}

.mp-nav__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.mp-main {
  flex: 1;
  width: 100%;
  max-width: 68rem;
  margin: 0 auto;
  padding: 2rem 1.25rem;
}
</style>
