import { fireEvent, render, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import ImportResumeView from "../src/views/ImportResumeView.vue";

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/portfolios/:portfolioId/import", component: ImportResumeView },
      { path: "/dashboard", component: { template: "<div />" } },
      { path: "/settings/sessions", component: { template: "<div />" } },
    ],
  });
}

describe("Frontend Resume Import & Manual Review (Phase 3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it("allows switching to manual entry and applying profile to portfolio", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/security/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-csrf" }), {
          status: 200,
        });
      }
      if (url.includes("/api/v1/imports/manual")) {
        return new Response(
          JSON.stringify({
            portfolioId: "22222222-2222-2222-2222-222222222222",
            sectionsUpdated: 1,
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const router = createTestRouter();
    await router.push("/portfolios/22222222-2222-2222-2222-222222222222/import");
    await router.isReady();

    const { getByRole, getByLabelText } = render(ImportResumeView, {
      global: { plugins: [router] },
    });

    await fireEvent.click(
      getByRole("button", { name: /Enter details manually/i })
    );

    await fireEvent.update(getByLabelText(/Full name/i), "Ada Lovelace");
    await fireEvent.click(
      getByRole("button", { name: /Apply to Portfolio/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/imports/manual",
        expect.objectContaining({ method: "POST" })
      );
    });
  });
});
