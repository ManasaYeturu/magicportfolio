import { fireEvent, render, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "../src/stores/auth";
import DashboardView from "../src/views/DashboardView.vue";
import LoginView from "../src/views/LoginView.vue";
import VerifyRequiredView from "../src/views/VerifyRequiredView.vue";

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/login", component: LoginView },
      { path: "/verify-required", component: VerifyRequiredView },
      { path: "/dashboard", component: DashboardView },
      { path: "/settings/sessions", component: { template: "<div />" } },
      { path: "/forgot-password", component: { template: "<div />" } },
      { path: "/register", component: { template: "<div />" } },
    ],
  });
}

describe("Frontend Auth & Dashboard (Step 2B)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it("renders LoginView and submits credentials", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/security/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
          status: 200,
        });
      }
      if (url.includes("/api/v1/auth/login")) {
        return new Response(
          JSON.stringify({
            user: {
              id: "11111111-1111-1111-1111-111111111111",
              email: "ada@example.com",
              fullName: "Ada Lovelace",
              emailVerified: true,
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const router = createTestRouter();
    await router.push("/login");
    await router.isReady();

    const { getByLabelText, getByRole } = render(LoginView, {
      global: { plugins: [router] },
    });

    await fireEvent.update(getByLabelText(/Email/i), "ada@example.com");
    await fireEvent.update(getByLabelText(/Password/i), "StrongPassword123!");
    await fireEvent.click(getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/auth/login",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("shows verification reminder and triggers resend in VerifyRequiredView", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/security/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
          status: 200,
        });
      }
      if (url.includes("/api/v1/auth/resend-verification")) {
        return new Response(
          JSON.stringify({ message: "Verification email has been sent." }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const authStore = useAuthStore();
    authStore.user = {
      id: "11111111-1111-1111-1111-111111111111",
      email: "pending@example.com",
      fullName: null,
      emailVerified: false,
      createdAt: new Date().toISOString(),
    };

    const router = createTestRouter();
    await router.push("/verify-required");
    await router.isReady();

    const { getByText, getByRole } = render(VerifyRequiredView, {
      global: { plugins: [router] },
    });

    expect(getByText("pending@example.com")).toBeTruthy();
    await fireEvent.click(
      getByRole("button", { name: /Resend verification email/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/auth/resend-verification",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("renders DashboardView portfolios and confirms before deleting", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/security/csrf")) {
          return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
            status: 200,
          });
        }
        if (url.endsWith("/api/v1/portfolios") && (!init?.method || init.method === "GET")) {
          return new Response(
            JSON.stringify({
              portfolios: [
                {
                  id: "22222222-2222-2222-2222-222222222222",
                  title: "Developer Portfolio",
                  slug: "dev-portfolio",
                  status: "DRAFT",
                  templateKey: null,
                  version: 1,
                  publishedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
              stats: { total: 1, drafts: 1, published: 0 },
            }),
            { status: 200 }
          );
        }
        if (
          url.includes("/api/v1/portfolios/22222222-2222-2222-2222-222222222222") &&
          init?.method === "DELETE"
        ) {
          return new Response(
            JSON.stringify({ message: "Portfolio deleted successfully." }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 404 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const authStore = useAuthStore();
    authStore.user = {
      id: "11111111-1111-1111-1111-111111111111",
      email: "ada@example.com",
      fullName: "Ada Lovelace",
      emailVerified: true,
      createdAt: new Date().toISOString(),
    };

    const router = createTestRouter();
    await router.push("/dashboard");
    await router.isReady();

    const { getByText, getByRole } = render(DashboardView, {
      global: { plugins: [router] },
    });

    await waitFor(() => {
      expect(getByText("Developer Portfolio")).toBeTruthy();
    });

    await fireEvent.click(getByRole("button", { name: /^Delete$/i }));
    expect(getByRole("dialog", { name: /Delete portfolio\?/i })).toBeTruthy();

    await fireEvent.click(
      getByRole("button", { name: /Delete portfolio/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/portfolios/22222222-2222-2222-2222-222222222222",
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });
});
