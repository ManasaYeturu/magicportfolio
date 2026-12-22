<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import { ApiClientError } from "../lib/api";
import { useAuthStore } from "../stores/auth";
import { useToastStore } from "../stores/toast";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const toastStore = useToastStore();

const token = ref(typeof route.query.token === "string" ? route.query.token : "");
const password = ref("");
const formError = ref("");

async function handleSubmit(): Promise<void> {
  formError.value = "";
  if (password.value.length < 8) {
    formError.value = "Password must be at least 8 characters.";
    return;
  }

  try {
    const message = await authStore.resetPassword(token.value, password.value);
    toastStore.push("success", message);
    await router.push("/login");
  } catch (error) {
    formError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to reset password.";
  }
}
</script>

<template>
  <main class="mp-auth-page">
    <BaseCard class="mp-auth-card">
      <h1 class="mp-auth-title">Set a new password</h1>
      <p class="mp-auth-subtitle">
        All active sessions will be signed out after resetting your password.
      </p>

      <p v-if="formError" class="mp-auth-alert" role="alert">
        {{ formError }}
      </p>

      <form class="mp-auth-form" @submit.prevent="handleSubmit">
        <BaseInput
          v-model="token"
          label="Reset token"
          placeholder="Paste reset token"
          required
        />
        <BaseInput
          v-model="password"
          label="New password"
          type="password"
          autocomplete="new-password"
          placeholder="At least 8 characters"
          required
        />
        <BaseButton type="submit" full-width :loading="authStore.loading">
          Reset password
        </BaseButton>
      </form>

      <p class="mp-auth-footer">
        <RouterLink to="/login">Back to sign in</RouterLink>
      </p>
    </BaseCard>
  </main>
</template>

<style scoped>
.mp-auth-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 1.5rem;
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
}
</style>
