import {
  PortfolioThemeConfigSchema,
  type AssetPurpose,
  type AssetResponse,
  type AssetSummary,
  type PortfolioEditorDetail,
  type PortfolioEditorResponse,
  type PortfolioTemplateDto,
  type TemplateListResponse,
} from "@magicportfolio/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { apiRequest, ApiClientError } from "../lib/api";

const MAX_HISTORY = 40;

export const useEditorStore = defineStore("editor", () => {
  const templates = ref<PortfolioTemplateDto[]>([]);
  const portfolio = ref<PortfolioEditorDetail | null>(null);
  const loading = ref(false);
  const savingStatus = ref<"idle" | "saving" | "saved" | "error">("idle");
  const saveError = ref("");
  const dirty = ref(false);

  const historyPast = ref<string[]>([]);
  const historyFuture = ref<string[]>([]);

  const canUndo = computed(() => historyPast.value.length > 0);
  const canRedo = computed(() => historyFuture.value.length > 0);

  let inFlightSave: Promise<void> | null = null;
  let queuedSave = false;

  function serializeState(detail: PortfolioEditorDetail): string {
    return JSON.stringify({
      title: detail.title,
      slug: detail.slug,
      templateKey: detail.templateKey,
      theme: detail.theme,
      sections: detail.sections,
    });
  }

  function recordSnapshot(): void {
    if (!portfolio.value) return;
    const snap = serializeState(portfolio.value);
    const last = historyPast.value[historyPast.value.length - 1];
    if (last === snap) return;
    historyPast.value.push(snap);
    if (historyPast.value.length > MAX_HISTORY) {
      historyPast.value.shift();
    }
    historyFuture.value = [];
  }

  function applySnapshot(snap: string): void {
    if (!portfolio.value) return;
    const parsed = JSON.parse(snap) as Pick<
      PortfolioEditorDetail,
      "title" | "slug" | "templateKey" | "theme" | "sections"
    >;
    portfolio.value.title = parsed.title;
    portfolio.value.slug = parsed.slug;
    portfolio.value.templateKey = parsed.templateKey;
    portfolio.value.theme = parsed.theme;
    portfolio.value.sections = parsed.sections;
    dirty.value = true;
  }

  function undo(): boolean {
    if (!portfolio.value || historyPast.value.length === 0) return false;
    historyFuture.value.push(serializeState(portfolio.value));
    const prev = historyPast.value.pop()!;
    applySnapshot(prev);
    return true;
  }

  function redo(): boolean {
    if (!portfolio.value || historyFuture.value.length === 0) return false;
    historyPast.value.push(serializeState(portfolio.value));
    const next = historyFuture.value.pop()!;
    applySnapshot(next);
    return true;
  }

  function switchTemplate(templateKey: string): void {
    if (!portfolio.value) return;
    recordSnapshot();
    portfolio.value.templateKey = templateKey;
    const tpl = templates.value.find((t) => t.key === templateKey);
    const tplTheme =
      tpl?.config &&
      typeof tpl.config === "object" &&
      "theme" in tpl.config &&
      tpl.config.theme
        ? tpl.config.theme
        : null;
    if (tplTheme) {
      portfolio.value.theme = PortfolioThemeConfigSchema.parse(tplTheme);
    }
    dirty.value = true;
  }

  async function loadEditor(portfolioId: string): Promise<void> {
    loading.value = true;
    saveError.value = "";
    savingStatus.value = "idle";
    dirty.value = false;
    historyPast.value = [];
    historyFuture.value = [];
    try {
      const [tplRes, portRes] = await Promise.all([
        apiRequest<TemplateListResponse>("/api/v1/templates"),
        apiRequest<PortfolioEditorResponse>(`/api/v1/portfolios/${portfolioId}`),
      ]);
      templates.value = tplRes.templates;
      portfolio.value = portRes.portfolio;
    } finally {
      loading.value = false;
    }
  }

  async function executeSave(): Promise<void> {
    if (!portfolio.value) return;
    const snap = portfolio.value;
    savingStatus.value = "saving";
    saveError.value = "";

    try {
      const res = await apiRequest<PortfolioEditorResponse>(
        `/api/v1/portfolios/${snap.id}/editor`,
        {
          method: "PUT",
          body: {
            expectedVersion: snap.version,
            title: snap.title || "Untitled Portfolio",
            slug: snap.slug,
            templateKey: snap.templateKey,
            theme: snap.theme,
            sections: snap.sections.map((s, index) => ({
              ...s,
              position: index,
            })),
          },
        }
      );

      if (portfolio.value) {
        portfolio.value.version = res.portfolio.version;
        portfolio.value.updatedAt = res.portfolio.updatedAt;
      }
      if (!queuedSave) {
        dirty.value = false;
        savingStatus.value = "saved";
      }
    } catch (error) {
      savingStatus.value = "error";
      saveError.value =
        error instanceof ApiClientError
          ? error.message
          : "Unable to save portfolio changes.";
      throw error;
    }
  }

  async function saveNow(): Promise<void> {
    if (!portfolio.value) return;

    if (inFlightSave) {
      queuedSave = true;
      await inFlightSave;
      return;
    }

    inFlightSave = (async () => {
      try {
        do {
          queuedSave = false;
          await executeSave();
        } while (queuedSave);
      } finally {
        inFlightSave = null;
      }
    })();

    await inFlightSave;
  }

  async function uploadImage(
    file: File,
    purpose: AssetPurpose,
    portfolioId: string
  ): Promise<AssetSummary> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("purpose", purpose);
    formData.append("portfolioId", portfolioId);

    const res = await apiRequest<AssetResponse>("/api/v1/assets", {
      method: "POST",
      body: formData,
    });
    return res.asset;
  }

  async function deleteImage(assetId: string): Promise<void> {
    await apiRequest(`/api/v1/assets/${assetId}`, {
      method: "DELETE",
    });
  }

  return {
    templates,
    portfolio,
    loading,
    savingStatus,
    saveError,
    dirty,
    canUndo,
    canRedo,
    recordSnapshot,
    undo,
    redo,
    switchTemplate,
    loadEditor,
    saveNow,
    uploadImage,
    deleteImage,
  };
});
