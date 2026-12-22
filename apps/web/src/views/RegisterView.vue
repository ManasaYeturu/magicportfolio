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

const fullName = ref("");
const email = ref("");
const password = ref("");
const formError = ref("");
const fieldErrors = ref<Record<string, string[]>>({});

async function handleSubmit(): Promise<void> {
  formError.value = "";
  fieldErrors.value = {};

  if (password.value.length < 8) {
    fieldErrors.value = {
      password: ["Password must be at least 8 characters."],
    };
    return;
  }

  try {
    await authStore.register({
      email: email.value,
      password: password.value,
      ...(fullName.value.trim() ? { fullName: fullName.value.trim() } : {}),
    });
    toastStore.push(
      "success",
      "Account created! Check your email for the verification link."
    );
    await router.push("/verify-required");
  } catch (error) {
    if (error instanceof ApiClientError) {
      formError.value = error.message;
      if (error.fieldErrors) {
        fieldErrors.value = error.fieldErrors;
      }
    } else {
      formError.value = "Unable to create account. Please try again.";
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
      <h1 class="mp-auth-title">Create account</h1>
      <p class="mp-auth-subtitle">
        Start building your professional portfolio website.
      </p>

      <p v-if="formError" class="mp-auth-alert" role="alert">
        {{ formError }}
      </p>

      <form class="mp-auth-form" @submit.prevent="handleSubmit">
        <BaseInput
          v-model="fullName"
          label="Full name"
          autocomplete="name"
          placeholder="Ada Lovelace"
          :error="fieldErrors.fullName?.[0]"
        />
        <BaseInput
          v-model="email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="you@example.com"
          :error="fieldErrors.email?.[0]"
          required
        />
        <BaseInput
          v-model="password"
          label="Password"
          type="password"
          autocomplete="new-password"
          placeholder="At least 8 characters"
          hint="Use 8–128 characters."
          :error="fieldErrors.password?.[0]"
          required
        />

        <BaseButton type="submit" full-width :loading="authStore.loading">
          Create account
        </BaseButton>
      </form>

      <p class="mp-auth-footer">
        Already have an account?
        <RouterLink to="/login">Sign in</RouterLink>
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

.mp-auth-footer {
  margin: 1.25rem 0 0;
  text-align: center;
  font-size: 0.875rem;
  color: var(--text-muted);
}
</style>
