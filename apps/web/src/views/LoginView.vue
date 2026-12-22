<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";
import { useThemeStore } from "../stores/theme";
import { useToastStore } from "../stores/toast";

const router = useRouter();
const authStore = useAuthStore();
const themeStore = useThemeStore();
const toastStore = useToastStore();

const email = ref("");
const password = ref("");
const formError = ref("");

async function handleSubmit(): Promise<void> {
  formError.value = "";
  try {
    const user = await authStore.login({
      email: email.value,
      password: password.value,
    });
    toastStore.push("success", "Welcome back!");
    await router.push(user.emailVerified ? "/dashboard" : "/verify-required");
  } catch (error) {
    if (error instanceof ApiClientError) {
      formError.value = error.message;
    } else {
      formError.value = "Unable to sign in. Please try again.";
    }
  }
}
</script>

<template>
  <main class="mp-auth-page">
    <div class="mp-auth-topbar">
      <span class="mp-auth-brand">MagicPortfolio</span>
      <BaseButton variant="ghost" @click="themeStore.toggleTheme()">
        {{ themeStore.theme === "light" ? "Dark" : "Light" }}
      </BaseButton>
    </div>

    <BaseCard class="mp-auth-card">
      <h1 class="mp-auth-title">Sign in</h1>
      <p class="mp-auth-subtitle">
        Access your portfolios and manage your account.
      </p>

      <p v-if="formError" class="mp-auth-alert" role="alert">
        {{ formError }}
      </p>

      <form class="mp-auth-form" @submit.prevent="handleSubmit">
        <BaseInput
          v-model="email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="you@example.com"
          required
        />
        <BaseInput
          v-model="password"
          label="Password"
          type="password"
          autocomplete="current-password"
          placeholder="Enter your password"
          required
        />

        <div class="mp-auth-links-row">
          <RouterLink to="/forgot-password">Forgot password?</RouterLink>
        </div>

        <BaseButton type="submit" full-width :loading="authStore.loading">
          Sign in
        </BaseButton>
      </form>

      <p class="mp-auth-footer">
        Don't have an account?
        <RouterLink to="/register">Create one</RouterLink>
      </p>
    </BaseCard>
  </main>
</template>

<style scoped>
.mp-auth-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.mp-auth-topbar {
  width: 100%;
  max-width: 26rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
}

.mp-auth-brand {
  font-weight: 700;
  font-size: 1.125rem;
}

.mp-auth-card {
  width: 100%;
  max-width: 26rem;
}

.mp-auth-title {
  margin: 0 0 0.25rem;
  font-size: 1.5rem;
}

.mp-auth-subtitle {
  margin: 0 0 1.25rem;
  color: var(--text-muted);
  font-size: 0.9375rem;
}

.mp-auth-alert {
  margin: 0 0 1rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-auth-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-auth-links-row {
  display: flex;
  justify-content: flex-end;
  font-size: 0.875rem;
}

.mp-auth-footer {
  margin: 1.25rem 0 0;
  text-align: center;
  font-size: 0.875rem;
  color: var(--text-muted);
}
</style>
