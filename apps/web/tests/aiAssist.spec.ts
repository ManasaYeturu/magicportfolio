import { fireEvent, render, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import PortfolioEditorView from "../src/views/PortfolioEditorView.vue";

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/portfolios/:portfolioId/edit", component: PortfolioEditorView },
      { path: "/dashboard", component: { template: "<div />" } },
      { path: "/settings/sessions", component: { template: "<div />" } },
    ],
  });
}

describe("Frontend AI Assist Review (Phase 5)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it("handles 503 AI_NOT_CONFIGURED gracefully and supports Accept & Apply", async () => {
    let suggestCount = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/security/csrf")) {
          return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
            status: 200,
          });
        }
        if (url.includes("/api/v1/templates")) {
          return new Response(JSON.stringify({ templates: [] }), {
            status: 200,
          });
        }
        if (url.endsWith("/ai/suggestions")) {
          return new Response(JSON.stringify({ suggestions: [] }), {
            status: 200,
          });
        }
        if (url.endsWith("/ai/suggest") && init?.method === "POST") {
          suggestCount++;
          if (suggestCount === 1) {
            return new Response(
              JSON.stringify({
                error: {
                  code: "AI_NOT_CONFIGURED",
                  message: "AI features are not configured on this server.",
                },
              }),
              { status: 503 }
            );
          }
          return new Response(
            JSON.stringify({
              suggestion: {
                id: "44444444-4444-4444-4444-444444444444",
                portfolioId: "33333333-3333-3333-3333-333333333333",
                sectionKey: "about",
                status: "PENDING",
                content: {
                  action: "improve_summary",
                  sectionKey: "about",
                  originalText: "I build web apps.",
                  suggestedText: "I build resilient web platforms.",
                },
                createdAt: new Date().toISOString(),
                reviewedAt: null,
              },
            }),
            { status: 201 }
          );
        }
        if (url.includes("/accept") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              portfolioVersion: 2,
              suggestion: {
                id: "44444444-4444-4444-4444-444444444444",
                portfolioId: "33333333-3333-3333-3333-333333333333",
                sectionKey: "about",
                status: "ACCEPTED",
                content: {
                  action: "improve_summary",
                  sectionKey: "about",
                  originalText: "I build web apps.",
                  suggestedText: "I build resilient web platforms.",
                },
                createdAt: new Date().toISOString(),
                reviewedAt: new Date().toISOString(),
              },
            }),
            { status: 200 }
          );
        }
        if (
          url.endsWith("/api/v1/portfolios/33333333-3333-3333-3333-333333333333")
        ) {
          return new Response(
            JSON.stringify({
              portfolio: {
                id: "33333333-3333-3333-3333-333333333333",
                title: "Ada Portfolio",
                slug: "ada-portfolio",
                status: "DRAFT",
                templateKey: "modern-developer",
                theme: { accentColor: "#6366f1", colorMode: "dark" },
                version: 1,
                updatedAt: new Date().toISOString(),
                sections: [
                  {
                    key: "hero",
                    title: "Hero",
                    position: 0,
                    visible: true,
                    content: { fullName: "Ada Lovelace", headline: "Engineer" },
                  },
                  {
                    key: "about",
                    title: "About Me",
                    position: 1,
                    visible: true,
                    content: { text: "I build web apps.", highlights: [] },
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 404 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const router = createTestRouter();
    await router.push("/portfolios/33333333-3333-3333-3333-333333333333/edit");
    await router.isReady();

    const { getByText, getByRole } = render(PortfolioEditorView, {
      global: { plugins: [router] },
    });

    await waitFor(() => {
      expect(getByText("I build web apps.")).toBeTruthy();
    });

    await fireEvent.click(getByRole("button", { name: /^AI Assist$/i }));
    await fireEvent.click(getByRole("button", { name: /Improve About/i }));

    await waitFor(() => {
      expect(getByText(/503 AI_NOT_CONFIGURED/i)).toBeTruthy();
    });

    // Second request returns a suggestion
    await fireEvent.click(getByRole("button", { name: /Improve About/i }));
    await waitFor(() => {
      expect(getByRole("button", { name: /Accept & Apply/i })).toBeTruthy();
    });

    await fireEvent.click(getByRole("button", { name: /Accept & Apply/i }));
    await waitFor(() => {
      expect(getByText("I build resilient web platforms.")).toBeTruthy();
    });
  });
});
