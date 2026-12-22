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

describe("Frontend Visual Website Builder (Step D)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it("switches templates preserving content, supports undo/redo, tablet/mobile viewports, preview mode, and saves", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/security/csrf")) {
          return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
            status: 200,
          });
        }
        if (url.includes("/api/v1/templates")) {
          return new Response(
            JSON.stringify({
              templates: [
                {
                  key: "modern-developer",
                  name: "Modern Developer",
                  description: "Tech",
                  version: 1,
                  config: { theme: { colorMode: "dark", accentColor: "#6366f1" } },
                },
                {
                  key: "creative-designer",
                  name: "Creative Designer",
                  description: "Design",
                  version: 1,
                  config: { theme: { colorMode: "light", accentColor: "#db2777" } },
                },
              ],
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
                    content: { text: "Pioneer of computing.", highlights: [] },
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/editor") && init?.method === "PUT") {
          return new Response(
            JSON.stringify({
              portfolio: {
                id: "33333333-3333-3333-3333-333333333333",
                title: "Ada Portfolio",
                slug: "ada-portfolio",
                status: "DRAFT",
                templateKey: "creative-designer",
                theme: { accentColor: "#db2777", colorMode: "light" },
                version: 2,
                updatedAt: new Date().toISOString(),
                sections: [],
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

    const { getAllByText, getByRole, container } = render(
      PortfolioEditorView,
      {
        global: { plugins: [router] },
      }
    );

    await waitFor(() => {
      expect(getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
    });

    // Switch to Templates tab and select Creative Designer
    await fireEvent.click(getByRole("button", { name: /^Templates$/i }));
    await fireEvent.click(getByRole("button", { name: /Creative Designer/i }));
    expect(container.querySelector(".mp-tpl--creative-designer")).toBeTruthy();
    expect(getAllByText("Ada Lovelace").length).toBeGreaterThan(0);

    // Undo restores modern-developer, Redo reapplies creative-designer
    await fireEvent.click(getByRole("button", { name: /^Undo$/i }));
    expect(container.querySelector(".mp-tpl--modern-developer")).toBeTruthy();
    await fireEvent.click(getByRole("button", { name: /^Redo$/i }));
    expect(container.querySelector(".mp-tpl--creative-designer")).toBeTruthy();

    // Tablet & Mobile viewport switches
    await fireEvent.click(getByRole("button", { name: /^Tablet$/i }));
    expect(container.querySelector(".mp-site--tablet")).toBeTruthy();
    await fireEvent.click(getByRole("button", { name: /^Mobile$/i }));
    expect(container.querySelector(".mp-site--mobile")).toBeTruthy();

    // Preview mode hides sidebar
    await fireEvent.click(getByRole("button", { name: /^Preview$/i }));
    expect(container.querySelector(".mp-builder__sidebar")).toBeNull();
    await fireEvent.click(getByRole("button", { name: /Exit Preview/i }));
    expect(container.querySelector(".mp-builder__sidebar")).toBeTruthy();

    // Save
    await fireEvent.click(getByRole("button", { name: /^Save$/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/portfolios/33333333-3333-3333-3333-333333333333/editor",
        expect.objectContaining({ method: "PUT" })
      );
    });
  });
});
