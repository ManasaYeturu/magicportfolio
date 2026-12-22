import type {
  AuthResponse,
  AuthUser,
  LoginRequest,
  MessageResponse,
  RegisterRequest,
  SessionsListResponse,
  SessionSummary,
} from "@magicportfolio/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { apiRequest, ApiClientError, clearCachedCsrfToken } from "../lib/api";

export const useAuthStore = defineStore("auth", () => {
  const user = ref<AuthUser | null>(null);
  const sessions = ref<SessionSummary[]>([]);
  const initialized = ref(false);
  const loading = ref(false);

  const isAuthenticated = computed(() => user.value !== null);
  const isEmailVerified = computed(() => user.value?.emailVerified === true);

  async function fetchMe(): Promise<AuthUser | null> {
    try {
      const data = await apiRequest<AuthResponse>("/api/v1/auth/me");
      user.value = data.user;
      return data.user;
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        user.value = null;
        return null;
      }
      throw error;
    } finally {
      initialized.value = true;
    }
  }

  async function ensureInitialized(): Promise<void> {
    if (initialized.value) return;
    await fetchMe().catch(() => {
      user.value = null;
      initialized.value = true;
    });
  }

  async function register(payload: RegisterRequest): Promise<AuthUser> {
    loading.value = true;
    try {
      const data = await apiRequest<AuthResponse>("/api/v1/auth/register", {
        method: "POST",
        body: payload,
      });
      user.value = data.user;
      initialized.value = true;
      return data.user;
    } finally {
      loading.value = false;
    }
  }

  async function login(payload: LoginRequest): Promise<AuthUser> {
    loading.value = true;
    try {
      const data = await apiRequest<AuthResponse>("/api/v1/auth/login", {
        method: "POST",
        body: payload,
      });
      user.value = data.user;
      initialized.value = true;
      return data.user;
    } finally {
      loading.value = false;
    }
  }

  async function logout(): Promise<void> {
    loading.value = true;
    try {
      await apiRequest<MessageResponse>("/api/v1/auth/logout", {
        method: "POST",
      });
    } finally {
      user.value = null;
      sessions.value = [];
      clearCachedCsrfToken();
      loading.value = false;
    }
  }

  async function verifyEmail(token: string): Promise<AuthUser> {
    loading.value = true;
    try {
      const data = await apiRequest<AuthResponse>("/api/v1/auth/verify-email", {
        method: "POST",
        body: { token },
      });
      user.value = data.user;
      initialized.value = true;
      return data.user;
    } finally {
      loading.value = false;
    }
  }

  async function resendVerification(): Promise<string> {
    loading.value = true;
    try {
      const data = await apiRequest<MessageResponse>(
        "/api/v1/auth/resend-verification",
        { method: "POST" }
      );
      return data.message;
    } finally {
      loading.value = false;
    }
  }

  async function forgotPassword(email: string): Promise<string> {
    loading.value = true;
    try {
      const data = await apiRequest<MessageResponse>(
        "/api/v1/auth/forgot-password",
        {
          method: "POST",
          body: { email },
        }
      );
      return data.message;
    } finally {
      loading.value = false;
    }
  }

  async function resetPassword(
    token: string,
    password: string
  ): Promise<string> {
    loading.value = true;
    try {
      const data = await apiRequest<MessageResponse>(
        "/api/v1/auth/reset-password",
        {
          method: "POST",
          body: { token, password },
        }
      );
      user.value = null;
      sessions.value = [];
      return data.message;
    } finally {
      loading.value = false;
    }
  }

  async function fetchSessions(): Promise<SessionSummary[]> {
    const data = await apiRequest<SessionsListResponse>(
      "/api/v1/auth/sessions"
    );
    sessions.value = data.sessions;
    return data.sessions;
  }

  async function revokeSession(sessionId: string): Promise<void> {
    await apiRequest<MessageResponse>(`/api/v1/auth/sessions/${sessionId}`, {
      method: "DELETE",
    });
    const target = sessions.value.find((s) => s.id === sessionId);
    sessions.value = sessions.value.filter((s) => s.id !== sessionId);
    if (target?.isCurrent) {
      user.value = null;
      sessions.value = [];
      clearCachedCsrfToken();
    }
  }

  async function revokeOtherSessions(): Promise<void> {
    await apiRequest<MessageResponse>("/api/v1/auth/sessions", {
      method: "DELETE",
    });
    sessions.value = sessions.value.filter((s) => s.isCurrent);
  }

  return {
    user,
    sessions,
    initialized,
    loading,
    isAuthenticated,
    isEmailVerified,
    fetchMe,
    ensureInitialized,
    register,
    login,
    logout,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    fetchSessions,
    revokeSession,
    revokeOtherSessions,
  };
});
