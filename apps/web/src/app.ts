import type { PortfolioEditorDetail } from "@magicportfolio/contracts";
import { createPinia } from "pinia";
import { createSSRApp } from "vue";
import {
  createMemoryHistory,
  createRouter,
  createWebHistory,
} from "vue-router";
import App from "./App.vue";
import { useAuthStore } from "./stores/auth";
import DashboardView from "./views/DashboardView.vue";
import ForgotPasswordView from "./views/ForgotPasswordView.vue";
import ImportResumeView from "./views/ImportResumeView.vue";
import LoginView from "./views/LoginView.vue";
import PortfolioEditorView from "./views/PortfolioEditorView.vue";
import PublicPortfolioView from "./views/PublicPortfolioView.vue";
import RegisterView from "./views/RegisterView.vue";
import ResetPasswordView from "./views/ResetPasswordView.vue";
import SessionsView from "./views/SessionsView.vue";
import VerifyEmailView from "./views/VerifyEmailView.vue";
import VerifyRequiredView from "./views/VerifyRequiredView.vue";

export function createApp(
  isServer = false,
  ssrContext?: { publicPortfolio?: PortfolioEditorDetail | null }
) {
  const pinia = createPinia();
  const router = createRouter({
    history: isServer ? createMemoryHistory() : createWebHistory(),
    routes: [
      {
        path: "/",
        redirect: "/dashboard",
      },
      {
        path: "/login",
        component: LoginView,
        meta: { guestOnly: true },
      },
      {
        path: "/register",
        component: RegisterView,
        meta: { guestOnly: true },
      },
      {
        path: "/forgot-password",
        component: ForgotPasswordView,
        meta: { guestOnly: true },
      },
      {
        path: "/reset-password",
        component: ResetPasswordView,
      },
      {
        path: "/verify-email",
        component: VerifyEmailView,
      },
      {
        path: "/verify-required",
        component: VerifyRequiredView,
        meta: { requiresAuth: true },
      },
      {
        path: "/dashboard",
        component: DashboardView,
        meta: { requiresAuth: true, requiresVerified: true },
      },
      {
        path: "/portfolios/:portfolioId/import",
        component: ImportResumeView,
        meta: { requiresAuth: true, requiresVerified: true },
      },
      {
        path: "/portfolios/:portfolioId/edit",
        component: PortfolioEditorView,
        meta: { requiresAuth: true, requiresVerified: true },
      },
      {
        path: "/settings/sessions",
        component: SessionsView,
        meta: { requiresAuth: true },
      },
      {
        path: "/p/:slug",
        component: PublicPortfolioView,
      },
      {
        path: "/:pathMatch(.*)*",
        redirect: "/dashboard",
      },
    ],
  });

  if (!isServer && typeof window !== "undefined") {
    router.beforeEach(async (to) => {
      const authStore = useAuthStore(pinia);
      await authStore.ensureInitialized();

      if (to.meta.requiresAuth && !authStore.isAuthenticated) {
        return "/login";
      }

      if (
        to.meta.requiresVerified &&
        authStore.isAuthenticated &&
        !authStore.isEmailVerified
      ) {
        return "/verify-required";
      }

      if (to.meta.guestOnly && authStore.isAuthenticated) {
        return authStore.isEmailVerified ? "/dashboard" : "/verify-required";
      }

      return true;
    });
  }

  const app = createSSRApp(App);
  app.provide("ssrPublicPortfolio", ssrContext?.publicPortfolio ?? null);
  app.use(pinia);
  app.use(router);
  return { app, router, pinia };
}
