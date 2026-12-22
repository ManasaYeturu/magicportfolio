<script setup lang="ts">
import type {
  ExportFormat,
  ExportJobResponse,
  PortfolioSectionDto,
  SectionSettings,
  WebsiteSectionKey,
} from "@magicportfolio/contracts";
import { SectionSettingsSchema } from "@magicportfolio/contracts";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import AppShell from "../components/layout/AppShell.vue";
import PortfolioRenderer from "../components/portfolio/PortfolioRenderer.vue";
import BaseBadge from "../components/ui/BaseBadge.vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import ColorField from "../components/ui/ColorField.vue";
import { apiRequest, ApiClientError } from "../lib/api";
import { useAiStore } from "../stores/ai";
import { useEditorStore } from "../stores/editor";
import { usePortfolioStore } from "../stores/portfolios";
import { useToastStore } from "../stores/toast";

type SidebarTab =
  | "content"
  | "sections"
  | "templates"
  | "colors"
  | "background"
  | "typography"
  | "layout"
  | "animations"
  | "assets"
  | "ai";

const SIDEBAR_TABS: Array<{ key: SidebarTab; label: string }> = [
  { key: "content", label: "Content" },
  { key: "sections", label: "Sections" },
  { key: "templates", label: "Templates" },
  { key: "colors", label: "Colors & Theme" },
  { key: "background", label: "Background" },
  { key: "typography", label: "Typography" },
  { key: "layout", label: "Layout" },
  { key: "animations", label: "Animations" },
  { key: "assets", label: "Images & Assets" },
  { key: "ai", label: "AI Assist" },
];

const AVAILABLE_SECTION_CATALOG: Array<{
  key: WebsiteSectionKey;
  title: string;
  defaultContent: Record<string, unknown>;
}> = [
  {
    key: "about",
    title: "About Me",
    defaultContent: { text: "", highlights: [] },
  },
  { key: "skills", title: "Skills", defaultContent: { items: [] } },
  { key: "projects", title: "Projects", defaultContent: { items: [] } },
  { key: "services", title: "Services", defaultContent: { items: [] } },
  { key: "experience", title: "Experience", defaultContent: { items: [] } },
  { key: "education", title: "Education", defaultContent: { items: [] } },
  { key: "achievements", title: "Achievements", defaultContent: { items: [] } },
  {
    key: "certifications",
    title: "Certifications",
    defaultContent: { items: [] },
  },
  { key: "testimonials", title: "Testimonials", defaultContent: { items: [] } },
  {
    key: "contact",
    title: "Contact",
    defaultContent: {
      heading: "Let's work together",
      subheading: "",
      email: "",
      phone: "",
      location: "",
      ctaLabel: "Send Email",
    },
  },
  { key: "links", title: "Social Links", defaultContent: { items: [] } },
];

const route = useRoute();
const router = useRouter();
const editorStore = useEditorStore();
const portfolioStore = usePortfolioStore();
const aiStore = useAiStore();
const toastStore = useToastStore();

const aiDraftEdits = ref<Record<string, string>>({});

const portfolioId = computed(() => String(route.params.portfolioId ?? ""));
const loadError = ref("");
const activeTab = ref<SidebarTab>("content");
const selectedSectionKey = ref<string>("hero");
const previewMode = ref(false);
const viewport = ref<"desktop" | "tablet" | "mobile">("desktop");
const replayKey = ref(0);
const skillDraft = ref("");
const highlightDraft = ref("");
const uploadingAvatar = ref(false);
const uploadingBg = ref(false);
const uploadingProjectIdx = ref<number | null>(null);
const publishing = ref(false);
const exportingFormat = ref<ExportFormat | null>(null);

async function handleExport(format: ExportFormat): Promise<void> {
  if (!editorStore.portfolio) return;
  exportingFormat.value = format;
  try {
    if (editorStore.dirty) {
      await editorStore.saveNow();
    }
    const res = await apiRequest<ExportJobResponse>(
      `/api/v1/portfolios/${editorStore.portfolio.id}/exports`,
      {
        method: "POST",
        body: { format },
      }
    );
    if (res.exportJob.downloadUrl && typeof window !== "undefined") {
      window.open(res.exportJob.downloadUrl, "_blank", "noopener");
      toastStore.push("success", `${format} export ready.`);
    }
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : `Unable to export ${format}.`
    );
  } finally {
    exportingFormat.value = null;
  }
}

async function handleTogglePublish(): Promise<void> {
  if (!editorStore.portfolio) return;
  publishing.value = true;
  try {
    if (editorStore.dirty) {
      await editorStore.saveNow();
    }
    const updated =
      editorStore.portfolio.status === "PUBLISHED"
        ? await portfolioStore.unpublishPortfolio(editorStore.portfolio.id)
        : await portfolioStore.publishPortfolio(editorStore.portfolio.id);
    editorStore.portfolio.status = updated.status;
    toastStore.push(
      "success",
      updated.status === "PUBLISHED"
        ? "Portfolio published!"
        : "Portfolio unpublished."
    );
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to update publish status."
    );
  } finally {
    publishing.value = false;
  }
}

let autosaveTimer: number | undefined;

function scheduleAutosave(captureSnapshot = true): void {
  if (captureSnapshot) {
    editorStore.recordSnapshot();
  }
  editorStore.dirty = true;
  if (typeof window === "undefined") return;
  if (autosaveTimer !== undefined) {
    window.clearTimeout(autosaveTimer);
  }
  autosaveTimer = window.setTimeout(() => {
    void editorStore.saveNow().catch(() => {});
  }, 1200);
}

async function handleManualSave(): Promise<void> {
  if (typeof window !== "undefined" && autosaveTimer !== undefined) {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = undefined;
  }
  try {
    await editorStore.saveNow();
    toastStore.push("success", "Portfolio saved.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to save portfolio."
    );
  }
}

function handleUndo(): void {
  if (editorStore.undo()) {
    scheduleAutosave(false);
  }
}

function handleRedo(): void {
  if (editorStore.redo()) {
    scheduleAutosave(false);
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
  if (editorStore.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
}

onMounted(async () => {
  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", handleBeforeUnload);
  }
  try {
    await editorStore.loadEditor(portfolioId.value);
    void aiStore.fetchSuggestions(portfolioId.value).catch(() => {});
    if (editorStore.portfolio?.sections.length) {
      selectedSectionKey.value = editorStore.portfolio.sections[0].key;
    }
  } catch (error) {
    loadError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to load portfolio editor.";
  }
});

onBeforeUnmount(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("beforeunload", handleBeforeUnload);
    if (autosaveTimer !== undefined) {
      window.clearTimeout(autosaveTimer);
    }
  }
});

onBeforeRouteLeave(() => {
  if (!editorStore.dirty) return true;
  if (typeof window === "undefined") return true;
  return window.confirm(
    "You have unsaved changes. Leave the editor without saving?"
  );
});

const selectedSection = computed<PortfolioSectionDto | null>(() => {
  const port = editorStore.portfolio;
  if (!port) return null;
  return (
    port.sections.find((s) => s.key === selectedSectionKey.value) ??
    port.sections[0] ??
    null
  );
});

const addableSections = computed(() => {
  const existing = new Set(
    editorStore.portfolio?.sections.map((s) => s.key) ?? []
  );
  return AVAILABLE_SECTION_CATALOG.filter((item) => !existing.has(item.key));
});

const heroSection = computed(
  () =>
    editorStore.portfolio?.sections.find(
      (s) => s.key === "hero" || s.key === "personal"
    ) ?? null
);

const projectsSection = computed(
  () =>
    editorStore.portfolio?.sections.find((s) => s.key === "projects") ?? null
);

function ensureSectionSettings(section: PortfolioSectionDto): SectionSettings {
  if (!section.settings) {
    section.settings = SectionSettingsSchema.parse({});
  }
  return section.settings;
}

function addSection(item: (typeof AVAILABLE_SECTION_CATALOG)[number]): void {
  const port = editorStore.portfolio;
  if (!port) return;
  scheduleAutosave();
  port.sections.push({
    key: item.key,
    title: item.title,
    position: port.sections.length,
    visible: true,
    content: { ...item.defaultContent },
    settings: SectionSettingsSchema.parse({}),
  });
  selectedSectionKey.value = item.key;
}

function removeSection(index: number): void {
  const port = editorStore.portfolio;
  if (!port) return;
  const target = port.sections[index];
  if (!target || target.key === "hero" || target.key === "personal") return;
  scheduleAutosave();
  port.sections.splice(index, 1);
  port.sections = port.sections.map((s, idx) => ({ ...s, position: idx }));
  if (selectedSectionKey.value === target.key) {
    selectedSectionKey.value = port.sections[0]?.key ?? "hero";
  }
}

function moveSection(index: number, direction: -1 | 1): void {
  const port = editorStore.portfolio;
  if (!port) return;
  const target = index + direction;
  if (target < 0 || target >= port.sections.length) return;
  scheduleAutosave();
  const next = [...port.sections];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  port.sections = next.map((sec, idx) => ({ ...sec, position: idx }));
}

function toggleSectionVisibility(section: PortfolioSectionDto): void {
  scheduleAutosave();
  section.visible = !section.visible;
}

function handleTemplateSwitch(templateKey: string): void {
  editorStore.switchTemplate(templateKey);
  scheduleAutosave(false);
}

function getItems(section: PortfolioSectionDto): Array<Record<string, unknown>> {
  if (!Array.isArray(section.content.items)) {
    section.content.items = [];
  }
  return section.content.items as Array<Record<string, unknown>>;
}

function getStringList(
  section: PortfolioSectionDto,
  field: "items" | "highlights"
): string[] {
  if (!Array.isArray(section.content[field])) {
    section.content[field] = [];
  }
  return section.content[field] as string[];
}

function addStringValue(
  section: PortfolioSectionDto,
  field: "items" | "highlights",
  raw: string
): boolean {
  const value = raw.trim();
  if (!value) return false;
  const list = getStringList(section, field);
  if (!list.includes(value)) {
    scheduleAutosave();
    list.push(value);
  }
  return true;
}

function addSkill(section: PortfolioSectionDto): void {
  addStringValue(section, "items", skillDraft.value);
  skillDraft.value = "";
}

function addHighlight(section: PortfolioSectionDto): void {
  addStringValue(section, "highlights", highlightDraft.value);
  highlightDraft.value = "";
}

function addItem(
  section: PortfolioSectionDto,
  template: Record<string, unknown>
): void {
  scheduleAutosave();
  getItems(section).push(template);
}

function removeItem(section: PortfolioSectionDto, idx: number): void {
  scheduleAutosave();
  getItems(section).splice(idx, 1);
}

async function handleAvatarUpload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !editorStore.portfolio || !heroSection.value) return;

  uploadingAvatar.value = true;
  try {
    const asset = await editorStore.uploadImage(
      file,
      "AVATAR",
      editorStore.portfolio.id
    );
    scheduleAutosave();
    heroSection.value.content.avatarAssetId = asset.id;
    toastStore.push("success", "Profile photo uploaded.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError ? error.message : "Image upload failed."
    );
  } finally {
    uploadingAvatar.value = false;
    input.value = "";
  }
}

async function removeAvatar(): Promise<void> {
  if (!heroSection.value) return;
  const assetId = heroSection.value.content.avatarAssetId;
  scheduleAutosave();
  heroSection.value.content.avatarAssetId = null;
  await handleManualSave();
  if (typeof assetId === "string") {
    await editorStore.deleteImage(assetId).catch(() => {});
  }
}

async function handleBackgroundImageUpload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !editorStore.portfolio) return;

  uploadingBg.value = true;
  try {
    const asset = await editorStore.uploadImage(
      file,
      "PORTFOLIO",
      editorStore.portfolio.id
    );
    scheduleAutosave();
    editorStore.portfolio.theme.background.type = "image";
    editorStore.portfolio.theme.background.imageAssetId = asset.id;
    toastStore.push("success", "Background image uploaded.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError ? error.message : "Image upload failed."
    );
  } finally {
    uploadingBg.value = false;
    input.value = "";
  }
}

async function removeBackgroundImage(): Promise<void> {
  if (!editorStore.portfolio) return;
  const assetId = editorStore.portfolio.theme.background.imageAssetId;
  scheduleAutosave();
  editorStore.portfolio.theme.background.imageAssetId = null;
  editorStore.portfolio.theme.background.type = "solid";
  await handleManualSave();
  if (typeof assetId === "string") {
    await editorStore.deleteImage(assetId).catch(() => {});
  }
}

async function requestAiImprovement(
  action: "improve_summary" | "improve_grammar" | "recommend_skills"
): Promise<void> {
  if (!editorStore.portfolio) return;
  const aboutSec = editorStore.portfolio.sections.find(
    (s) => s.key === "about" || s.key === "summary"
  );
  const heroSec = heroSection.value;
  const inputText =
    String(aboutSec?.content.text ?? "").trim() ||
    String(heroSec?.content.tagline ?? "").trim() ||
    String(heroSec?.content.headline ?? "").trim();

  if (!inputText) {
    toastStore.push(
      "info",
      "Add some text to About Me or Hero first so AI can review it."
    );
    return;
  }

  try {
    const suggestion = await aiStore.requestSuggestion(
      editorStore.portfolio.id,
      {
        action,
        sectionKey: action === "recommend_skills" ? "skills" : "about",
        inputText,
        contextHeadline: String(heroSec?.content.headline ?? "").trim() || undefined,
      }
    );
    if (suggestion) {
      aiDraftEdits.value[suggestion.id] = suggestion.content.suggestedText;
      toastStore.push("success", "AI suggestion ready for your review.");
    }
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to generate AI suggestion."
    );
  }
}

async function handleAcceptAiSuggestion(suggestionId: string): Promise<void> {
  if (!editorStore.portfolio) return;
  const suggestion = aiStore.suggestions.find((s) => s.id === suggestionId);
  if (!suggestion) return;

  const editedText = aiDraftEdits.value[suggestionId];
  try {
    const res = await aiStore.acceptSuggestion(
      editorStore.portfolio.id,
      suggestionId,
      editedText
    );
    editorStore.portfolio.version = res.portfolioVersion;

    // Mirror accepted content into local editor state immediately
    const targetSec = editorStore.portfolio.sections.find(
      (s) => s.key === suggestion.sectionKey
    );
    if (targetSec) {
      if (
        suggestion.content.action === "recommend_skills" &&
        suggestion.content.suggestedItems
      ) {
        const current = getStringList(targetSec, "items");
        for (const item of suggestion.content.suggestedItems) {
          if (!current.includes(item)) current.push(item);
        }
      } else if (targetSec.key === "about") {
        targetSec.content.text = editedText ?? suggestion.content.suggestedText;
      }
    }
    toastStore.push("success", "AI suggestion applied.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to apply AI suggestion."
    );
  }
}

async function handleRejectAiSuggestion(suggestionId: string): Promise<void> {
  if (!editorStore.portfolio) return;
  try {
    await aiStore.rejectSuggestion(editorStore.portfolio.id, suggestionId);
    toastStore.push("info", "AI suggestion rejected.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError
        ? error.message
        : "Unable to reject AI suggestion."
    );
  }
}

async function handleProjectImageUpload(
  event: Event,
  item: Record<string, unknown>,
  idx: number
): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !editorStore.portfolio) return;

  uploadingProjectIdx.value = idx;
  try {
    const asset = await editorStore.uploadImage(
      file,
      "PORTFOLIO",
      editorStore.portfolio.id
    );
    scheduleAutosave();
    item.imageAssetId = asset.id;
    toastStore.push("success", "Project image uploaded.");
  } catch (error) {
    toastStore.push(
      "error",
      error instanceof ApiClientError ? error.message : "Image upload failed."
    );
  } finally {
    uploadingProjectIdx.value = null;
    input.value = "";
  }
}

async function removeProjectImage(item: Record<string, unknown>): Promise<void> {
  const assetId = item.imageAssetId;
  scheduleAutosave();
  item.imageAssetId = null;
  await handleManualSave();
  if (typeof assetId === "string") {
    await editorStore.deleteImage(assetId).catch(() => {});
  }
}

const statusLabel = computed(() => {
  if (editorStore.savingStatus === "saving") return "Saving...";
  if (editorStore.savingStatus === "error") return "Save failed";
  if (editorStore.dirty) return "Unsaved changes";
  if (editorStore.savingStatus === "saved") return "All changes saved";
  return "Draft";
});

const statusTone = computed(() => {
  if (editorStore.savingStatus === "error") return "danger";
  if (editorStore.dirty || editorStore.savingStatus === "saving") return "warning";
  if (editorStore.savingStatus === "saved") return "success";
  return "neutral";
});
</script>

<template>
  <AppShell>
    <div v-if="loadError" class="mp-ed-state">
      <BaseCard>
        <p class="mp-ed-error" role="alert">{{ loadError }}</p>
        <BaseButton variant="secondary" @click="router.push('/dashboard')">
          Back to Dashboard
        </BaseButton>
      </BaseCard>
    </div>

    <div
      v-else-if="editorStore.loading || !editorStore.portfolio"
      class="mp-ed-state"
    >
      <BaseCard>
        <p class="mp-ed-muted">Loading website builder...</p>
      </BaseCard>
    </div>

    <div v-else class="mp-builder">
      <!-- Top Toolbar -->
      <div class="mp-builder__bar">
        <div class="mp-builder__bar-group">
          <BaseButton variant="secondary" @click="router.push('/dashboard')">
            Dashboard
          </BaseButton>
          <h1 class="mp-builder__title">
            {{ editorStore.portfolio.title || "Website Builder" }}
          </h1>
          <BaseBadge :tone="statusTone">{{ statusLabel }}</BaseBadge>
        </div>

        <div class="mp-builder__bar-group">
          <BaseButton
            variant="secondary"
            :disabled="!editorStore.canUndo"
            @click="handleUndo"
          >
            Undo
          </BaseButton>
          <BaseButton
            variant="secondary"
            :disabled="!editorStore.canRedo"
            @click="handleRedo"
          >
            Redo
          </BaseButton>

          <div class="mp-vp-group" role="group" aria-label="Preview viewport">
            <BaseButton
              :variant="viewport === 'desktop' ? 'primary' : 'secondary'"
              @click="viewport = 'desktop'"
            >
              Desktop
            </BaseButton>
            <BaseButton
              :variant="viewport === 'tablet' ? 'primary' : 'secondary'"
              @click="viewport = 'tablet'"
            >
              Tablet
            </BaseButton>
            <BaseButton
              :variant="viewport === 'mobile' ? 'primary' : 'secondary'"
              @click="viewport = 'mobile'"
            >
              Mobile
            </BaseButton>
          </div>

          <BaseButton
            :variant="previewMode ? 'primary' : 'secondary'"
            @click="previewMode = !previewMode"
          >
            {{ previewMode ? "Exit Preview" : "Preview" }}
          </BaseButton>

          <BaseButton
            :loading="editorStore.savingStatus === 'saving'"
            @click="handleManualSave"
          >
            Save
          </BaseButton>
          <BaseButton
            variant="secondary"
            :loading="publishing"
            @click="handleTogglePublish"
          >
            {{
              editorStore.portfolio.status === "PUBLISHED"
                ? "Unpublish"
                : "Publish"
            }}
          </BaseButton>
          <a
            v-if="editorStore.portfolio.status === 'PUBLISHED'"
            :href="`/p/${encodeURIComponent(editorStore.portfolio.slug)}`"
            target="_blank"
            rel="noopener noreferrer"
            class="mp-live-link"
          >
            View Live ↗
          </a>
          <BaseButton
            variant="secondary"
            :loading="exportingFormat === 'HTML'"
            @click="handleExport('HTML')"
          >
            Export HTML
          </BaseButton>
          <BaseButton
            variant="secondary"
            :loading="exportingFormat === 'ZIP'"
            @click="handleExport('ZIP')"
          >
            Export ZIP
          </BaseButton>
          <BaseButton
            variant="secondary"
            :loading="exportingFormat === 'PDF'"
            @click="handleExport('PDF')"
          >
            Export PDF
          </BaseButton>
        </div>
      </div>

      <p v-if="editorStore.saveError" class="mp-ed-error" role="alert">
        {{ editorStore.saveError }}
      </p>

      <!-- Workspace: 9-Tab Left Sidebar + Center Live Website Preview -->
      <div
        :class="[
          'mp-builder__workspace',
          { 'mp-builder__workspace--preview': previewMode },
        ]"
      >
        <aside v-if="!previewMode" class="mp-builder__sidebar">
          <nav class="mp-tabs" aria-label="Website builder panels">
            <button
              v-for="tab in SIDEBAR_TABS"
              :key="tab.key"
              type="button"
              :class="[
                'mp-tab-btn',
                { 'mp-tab-btn--active': activeTab === tab.key },
              ]"
              @click="activeTab = tab.key"
            >
              {{ tab.label }}
            </button>
          </nav>

          <BaseCard class="mp-panel">
            <!-- 1. CONTENT TAB -->
            <div v-if="activeTab === 'content'" class="mp-panel__stack">
              <h2>Section Content</h2>
              <label class="mp-field-label">
                <span>Editing section</span>
                <select v-model="selectedSectionKey" class="mp-select">
                  <option
                    v-for="sec in editorStore.portfolio.sections"
                    :key="sec.key"
                    :value="sec.key"
                  >
                    {{ sec.title }}
                  </option>
                </select>
              </label>

              <template v-if="selectedSection">
                <BaseInput
                  :model-value="selectedSection.title"
                  label="Section heading"
                  @update:model-value="
                    (v) => {
                      selectedSection!.title = v;
                      scheduleAutosave();
                    }
                  "
                />

                <!-- Hero -->
                <div
                  v-if="
                    selectedSection.key === 'hero' ||
                    selectedSection.key === 'personal'
                  "
                  class="mp-panel__stack"
                >
                  <BaseInput
                    :model-value="String(selectedSection.content.fullName ?? '')"
                    label="Display name"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.fullName = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="String(selectedSection.content.headline ?? '')"
                    label="Role / Headline"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.headline = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="String(selectedSection.content.tagline ?? '')"
                    label="Hero intro tagline"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.tagline = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="
                      String(selectedSection.content.availabilityBadge ?? '')
                    "
                    label="Availability badge"
                    placeholder="AVAILABLE FOR WORK"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.availabilityBadge = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="
                      String(selectedSection.content.ctaPrimaryLabel ?? '')
                    "
                    label="Primary CTA label"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.ctaPrimaryLabel = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="
                      String(selectedSection.content.ctaSecondaryLabel ?? '')
                    "
                    label="Secondary CTA label"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.ctaSecondaryLabel = v;
                        scheduleAutosave();
                      }
                    "
                  />
                </div>

                <!-- About -->
                <div
                  v-else-if="
                    selectedSection.key === 'about' ||
                    selectedSection.key === 'summary'
                  "
                  class="mp-panel__stack"
                >
                  <label class="mp-field-label">
                    <span>About text</span>
                    <textarea
                      :value="String(selectedSection.content.text ?? '')"
                      rows="5"
                      class="mp-textarea"
                      @input="
                        (e) => {
                          selectedSection!.content.text = (
                            e.target as HTMLTextAreaElement
                          ).value;
                          scheduleAutosave();
                        }
                      "
                    />
                  </label>
                  <div class="mp-inline-add">
                    <BaseInput
                      v-model="highlightDraft"
                      label="Add highlight"
                      placeholder="10+ years experience"
                      @keydown.enter.prevent="addHighlight(selectedSection)"
                    />
                    <BaseButton
                      variant="secondary"
                      @click="addHighlight(selectedSection)"
                    >
                      Add
                    </BaseButton>
                  </div>
                  <div class="mp-tags">
                    <span
                      v-for="(hl, idx) in getStringList(
                        selectedSection,
                        'highlights'
                      )"
                      :key="idx"
                      class="mp-tag"
                    >
                      {{ hl }}
                      <button
                        type="button"
                        aria-label="Remove highlight"
                        @click="
                          () => {
                            scheduleAutosave();
                            getStringList(selectedSection!, 'highlights').splice(
                              idx,
                              1
                            );
                          }
                        "
                      >
                        ×
                      </button>
                    </span>
                  </div>
                </div>

                <!-- Skills -->
                <div
                  v-else-if="selectedSection.key === 'skills'"
                  class="mp-panel__stack"
                >
                  <div class="mp-inline-add">
                    <BaseInput
                      v-model="skillDraft"
                      label="Add skill"
                      placeholder="TypeScript"
                      @keydown.enter.prevent="addSkill(selectedSection)"
                    />
                    <BaseButton
                      variant="secondary"
                      @click="addSkill(selectedSection)"
                    >
                      Add
                    </BaseButton>
                  </div>
                  <div class="mp-tags">
                    <span
                      v-for="(skill, idx) in getStringList(
                        selectedSection,
                        'items'
                      )"
                      :key="idx"
                      class="mp-tag"
                    >
                      {{ skill }}
                      <button
                        type="button"
                        aria-label="Remove skill"
                        @click="
                          () => {
                            scheduleAutosave();
                            getStringList(selectedSection!, 'items').splice(
                              idx,
                              1
                            );
                          }
                        "
                      >
                        ×
                      </button>
                    </span>
                  </div>
                </div>

                <!-- Projects -->
                <div
                  v-else-if="selectedSection.key === 'projects'"
                  class="mp-panel__stack"
                >
                  <div
                    v-for="(item, idx) in getItems(selectedSection)"
                    :key="idx"
                    class="mp-subbox"
                  >
                    <BaseInput
                      :model-value="String(item.name ?? '')"
                      label="Project name"
                      @update:model-value="
                        (v) => {
                          item.name = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      :model-value="String(item.url ?? '')"
                      label="Project URL"
                      placeholder="https://github.com/..."
                      @update:model-value="
                        (v) => {
                          item.url = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <textarea
                      :value="String(item.description ?? '')"
                      rows="2"
                      class="mp-textarea"
                      placeholder="Description"
                      @input="
                        (e) => {
                          item.description = (
                            e.target as HTMLTextAreaElement
                          ).value;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseButton
                      variant="ghost"
                      @click="removeItem(selectedSection, idx)"
                    >
                      Remove project
                    </BaseButton>
                  </div>
                  <BaseButton
                    variant="secondary"
                    @click="
                      addItem(selectedSection, {
                        name: '',
                        url: '',
                        description: '',
                        technologies: [],
                        imageAssetId: null,
                      })
                    "
                  >
                    Add project
                  </BaseButton>
                </div>

                <!-- Services -->
                <div
                  v-else-if="selectedSection.key === 'services'"
                  class="mp-panel__stack"
                >
                  <div
                    v-for="(item, idx) in getItems(selectedSection)"
                    :key="idx"
                    class="mp-subbox"
                  >
                    <BaseInput
                      :model-value="String(item.title ?? '')"
                      label="Service title"
                      @update:model-value="
                        (v) => {
                          item.title = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      :model-value="String(item.priceLabel ?? '')"
                      label="Rate / Badge"
                      placeholder="$2,500+"
                      @update:model-value="
                        (v) => {
                          item.priceLabel = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <textarea
                      :value="String(item.description ?? '')"
                      rows="2"
                      class="mp-textarea"
                      placeholder="Service details"
                      @input="
                        (e) => {
                          item.description = (
                            e.target as HTMLTextAreaElement
                          ).value;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseButton
                      variant="ghost"
                      @click="removeItem(selectedSection, idx)"
                    >
                      Remove service
                    </BaseButton>
                  </div>
                  <BaseButton
                    variant="secondary"
                    @click="
                      addItem(selectedSection, {
                        title: '',
                        description: '',
                        priceLabel: '',
                      })
                    "
                  >
                    Add service
                  </BaseButton>
                </div>

                <!-- Testimonials -->
                <div
                  v-else-if="selectedSection.key === 'testimonials'"
                  class="mp-panel__stack"
                >
                  <div
                    v-for="(item, idx) in getItems(selectedSection)"
                    :key="idx"
                    class="mp-subbox"
                  >
                    <BaseInput
                      :model-value="String(item.author ?? '')"
                      label="Author"
                      @update:model-value="
                        (v) => {
                          item.author = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      :model-value="String(item.role ?? '')"
                      label="Role / Company"
                      @update:model-value="
                        (v) => {
                          item.role = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <textarea
                      :value="String(item.quote ?? '')"
                      rows="2"
                      class="mp-textarea"
                      placeholder="Testimonial quote"
                      @input="
                        (e) => {
                          item.quote = (
                            e.target as HTMLTextAreaElement
                          ).value;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseButton
                      variant="ghost"
                      @click="removeItem(selectedSection, idx)"
                    >
                      Remove
                    </BaseButton>
                  </div>
                  <BaseButton
                    variant="secondary"
                    @click="
                      addItem(selectedSection, {
                        author: '',
                        role: '',
                        quote: '',
                      })
                    "
                  >
                    Add testimonial
                  </BaseButton>
                </div>

                <!-- Achievements -->
                <div
                  v-else-if="selectedSection.key === 'achievements'"
                  class="mp-panel__stack"
                >
                  <div
                    v-for="(item, idx) in getItems(selectedSection)"
                    :key="idx"
                    class="mp-subbox"
                  >
                    <BaseInput
                      :model-value="String(item.metric ?? '')"
                      label="Metric / Highlight"
                      placeholder="50k+ users"
                      @update:model-value="
                        (v) => {
                          item.metric = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      :model-value="String(item.title ?? '')"
                      label="Title"
                      @update:model-value="
                        (v) => {
                          item.title = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseButton
                      variant="ghost"
                      @click="removeItem(selectedSection, idx)"
                    >
                      Remove
                    </BaseButton>
                  </div>
                  <BaseButton
                    variant="secondary"
                    @click="
                      addItem(selectedSection, {
                        title: '',
                        metric: '',
                        description: '',
                        date: '',
                      })
                    "
                  >
                    Add achievement
                  </BaseButton>
                </div>

                <!-- Contact -->
                <div
                  v-else-if="selectedSection.key === 'contact'"
                  class="mp-panel__stack"
                >
                  <BaseInput
                    :model-value="String(selectedSection.content.heading ?? '')"
                    label="Heading"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.heading = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="String(selectedSection.content.subheading ?? '')"
                    label="Subheading"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.subheading = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="String(selectedSection.content.email ?? '')"
                    label="Contact email"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.email = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <BaseInput
                    :model-value="String(selectedSection.content.ctaLabel ?? '')"
                    label="Button label"
                    @update:model-value="
                      (v) => {
                        selectedSection!.content.ctaLabel = v;
                        scheduleAutosave();
                      }
                    "
                  />
                </div>

                <!-- Experience / Education / Certifications / Links -->
                <div v-else class="mp-panel__stack">
                  <div
                    v-for="(item, idx) in getItems(selectedSection)"
                    :key="idx"
                    class="mp-subbox"
                  >
                    <BaseInput
                      v-if="selectedSection.key === 'experience'"
                      :model-value="String(item.role ?? '')"
                      label="Role"
                      @update:model-value="
                        (v) => {
                          item.role = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'experience'"
                      :model-value="String(item.company ?? '')"
                      label="Company"
                      @update:model-value="
                        (v) => {
                          item.company = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'education'"
                      :model-value="String(item.institution ?? '')"
                      label="Institution"
                      @update:model-value="
                        (v) => {
                          item.institution = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'education'"
                      :model-value="String(item.degree ?? '')"
                      label="Degree"
                      @update:model-value="
                        (v) => {
                          item.degree = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'certifications'"
                      :model-value="String(item.name ?? '')"
                      label="Certification"
                      @update:model-value="
                        (v) => {
                          item.name = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'links'"
                      :model-value="String(item.label ?? '')"
                      label="Platform label"
                      @update:model-value="
                        (v) => {
                          item.label = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseInput
                      v-if="selectedSection.key === 'links'"
                      :model-value="String(item.url ?? '')"
                      label="URL"
                      placeholder="https://github.com/..."
                      @update:model-value="
                        (v) => {
                          item.url = v;
                          scheduleAutosave();
                        }
                      "
                    />
                    <BaseButton
                      variant="ghost"
                      @click="removeItem(selectedSection, idx)"
                    >
                      Remove
                    </BaseButton>
                  </div>
                  <BaseButton
                    variant="secondary"
                    @click="
                      addItem(
                        selectedSection,
                        selectedSection.key === 'experience'
                          ? {
                              role: '',
                              company: '',
                              period: '',
                              location: '',
                              description: '',
                            }
                          : selectedSection.key === 'education'
                          ? {
                              institution: '',
                              degree: '',
                              period: '',
                              details: '',
                            }
                          : selectedSection.key === 'certifications'
                          ? { name: '', issuer: '', date: '' }
                          : { label: '', url: '' }
                      )
                    "
                  >
                    Add item
                  </BaseButton>
                </div>
              </template>
            </div>

            <!-- 2. SECTIONS TAB -->
            <div v-else-if="activeTab === 'sections'" class="mp-panel__stack">
              <h2>Manage Website Sections</h2>
              <div
                v-for="(sec, idx) in editorStore.portfolio.sections"
                :key="sec.key"
                class="mp-subbox"
              >
                <div class="mp-sec-row">
                  <label class="mp-check-label">
                    <input
                      type="checkbox"
                      :checked="sec.visible"
                      @change="toggleSectionVisibility(sec)"
                    />
                    <span>{{ sec.title }}</span>
                  </label>
                  <div class="mp-sec-actions">
                    <BaseButton
                      variant="ghost"
                      :disabled="idx === 0"
                      :aria-label="`Move ${sec.title} up`"
                      @click="moveSection(idx, -1)"
                    >
                      ↑
                    </BaseButton>
                    <BaseButton
                      variant="ghost"
                      :disabled="idx === editorStore.portfolio.sections.length - 1"
                      :aria-label="`Move ${sec.title} down`"
                      @click="moveSection(idx, 1)"
                    >
                      ↓
                    </BaseButton>
                    <BaseButton
                      v-if="sec.key !== 'hero' && sec.key !== 'personal'"
                      variant="ghost"
                      @click="removeSection(idx)"
                    >
                      Remove
                    </BaseButton>
                  </div>
                </div>

                <!-- Per-Section Background & Layout -->
                <div class="mp-grid-2">
                  <label class="mp-field-label">
                    <span>Background</span>
                    <select
                      :value="ensureSectionSettings(sec).backgroundType"
                      class="mp-select"
                      @change="
                        (e) => {
                          ensureSectionSettings(sec).backgroundType = (
                            e.target as HTMLSelectElement
                          ).value as SectionSettings['backgroundType'];
                          scheduleAutosave();
                        }
                      "
                    >
                      <option value="inherit">Inherit page</option>
                      <option value="solid">Solid color</option>
                      <option value="gradient">Gradient</option>
                    </select>
                  </label>
                  <label class="mp-field-label">
                    <span>Padding</span>
                    <select
                      :value="ensureSectionSettings(sec).padding"
                      class="mp-select"
                      @change="
                        (e) => {
                          ensureSectionSettings(sec).padding = (
                            e.target as HTMLSelectElement
                          ).value as SectionSettings['padding'];
                          scheduleAutosave();
                        }
                      "
                    >
                      <option value="compact">Compact</option>
                      <option value="normal">Normal</option>
                      <option value="relaxed">Relaxed</option>
                    </select>
                  </label>
                </div>

                <ColorField
                  v-if="ensureSectionSettings(sec).backgroundType === 'solid'"
                  :model-value="ensureSectionSettings(sec).backgroundColor"
                  label="Section color"
                  @update:model-value="
                    (v) => {
                      ensureSectionSettings(sec).backgroundColor = v;
                      scheduleAutosave();
                    }
                  "
                />
                <div
                  v-if="ensureSectionSettings(sec).backgroundType === 'gradient'"
                  class="mp-grid-2"
                >
                  <ColorField
                    :model-value="ensureSectionSettings(sec).gradientFrom"
                    label="From"
                    @update:model-value="
                      (v) => {
                        ensureSectionSettings(sec).gradientFrom = v;
                        scheduleAutosave();
                      }
                    "
                  />
                  <ColorField
                    :model-value="ensureSectionSettings(sec).gradientTo"
                    label="To"
                    @update:model-value="
                      (v) => {
                        ensureSectionSettings(sec).gradientTo = v;
                        scheduleAutosave();
                      }
                    "
                  />
                </div>
              </div>

              <div v-if="addableSections.length > 0" class="mp-panel__stack">
                <h3>Add Section</h3>
                <div class="mp-add-grid">
                  <BaseButton
                    v-for="item in addableSections"
                    :key="item.key"
                    variant="secondary"
                    @click="addSection(item)"
                  >
                    + {{ item.title }}
                  </BaseButton>
                </div>
              </div>
            </div>

            <!-- 3. TEMPLATES TAB -->
            <div v-else-if="activeTab === 'templates'" class="mp-panel__stack">
              <h2>Website Templates</h2>
              <p class="mp-ed-muted">
                Switching templates updates the layout and visual preset while
                preserving all your content.
              </p>
              <button
                v-for="tpl in editorStore.templates"
                :key="tpl.key"
                type="button"
                :class="[
                  'mp-tpl-choice',
                  {
                    'mp-tpl-choice--active':
                      editorStore.portfolio.templateKey === tpl.key,
                  },
                ]"
                @click="handleTemplateSwitch(tpl.key)"
              >
                <strong>{{ tpl.name }}</strong>
                <span>{{ tpl.description }}</span>
              </button>
            </div>

            <!-- 4. COLORS & THEME TAB -->
            <div v-else-if="activeTab === 'colors'" class="mp-panel__stack">
              <h2>Colors & Theme</h2>
              <label class="mp-field-label">
                <span>Color mode</span>
                <select
                  :value="editorStore.portfolio.theme.colorMode"
                  class="mp-select"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.colorMode = (
                        e.target as HTMLSelectElement
                      ).value as 'light' | 'dark';
                      scheduleAutosave();
                    }
                  "
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <div class="mp-grid-2">
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.pageBg"
                  label="Page background"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.pageBg = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.surfaceBg"
                  label="Card surface"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.surfaceBg = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.primary"
                  label="Primary"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.primary = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.secondary"
                  label="Secondary"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.secondary = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.accent"
                  label="Accent"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.accent = v;
                      editorStore.portfolio!.theme.accentColor = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.headingText"
                  label="Heading text"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.headingText = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.bodyText"
                  label="Body text"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.bodyText = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.buttonBg"
                  label="Button fill"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.buttonBg = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.buttonText"
                  label="Button text"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.buttonText = v;
                      scheduleAutosave();
                    }
                  "
                />
                <ColorField
                  :model-value="editorStore.portfolio.theme.colors.border"
                  label="Border"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.colors.border = v;
                      scheduleAutosave();
                    }
                  "
                />
              </div>
            </div>

            <!-- 5. BACKGROUND TAB -->
            <div v-else-if="activeTab === 'background'" class="mp-panel__stack">
              <h2>Page Background</h2>
              <label class="mp-field-label">
                <span>Background type</span>
                <select
                  :value="editorStore.portfolio.theme.background.type"
                  class="mp-select"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.background.type = (
                        e.target as HTMLSelectElement
                      ).value as 'solid' | 'gradient' | 'image' | 'video';
                      scheduleAutosave();
                    }
                  "
                >
                  <option value="solid">Solid color</option>
                  <option value="gradient">Multi-stop gradient</option>
                  <option value="image">Custom image</option>
                  <option value="video">HTTPS video (.mp4 / .webm)</option>
                </select>
              </label>

              <ColorField
                v-if="editorStore.portfolio.theme.background.type === 'solid'"
                :model-value="editorStore.portfolio.theme.background.solidColor"
                label="Background color"
                @update:model-value="
                  (v) => {
                    editorStore.portfolio!.theme.background.solidColor = v;
                    scheduleAutosave();
                  }
                "
              />

              <template
                v-else-if="
                  editorStore.portfolio.theme.background.type === 'gradient'
                "
              >
                <label class="mp-field-label">
                  <span>
                    Gradient angle ({{
                      editorStore.portfolio.theme.background.gradientAngle
                    }}°)
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    :value="editorStore.portfolio.theme.background.gradientAngle"
                    @input="
                      (e) => {
                        editorStore.portfolio!.theme.background.gradientAngle =
                          Number((e.target as HTMLInputElement).value);
                        scheduleAutosave();
                      }
                    "
                  />
                </label>
                <div
                  v-for="(stop, idx) in editorStore.portfolio.theme.background
                    .gradientStops"
                  :key="idx"
                  class="mp-subbox"
                >
                  <ColorField
                    :model-value="stop.color"
                    :label="`Stop ${idx + 1} (${stop.position}%)`"
                    @update:model-value="
                      (v) => {
                        stop.color = v;
                        scheduleAutosave();
                      }
                    "
                  />
                </div>
                <label class="mp-check-label">
                  <input
                    type="checkbox"
                    :checked="
                      editorStore.portfolio.theme.background.animatedGradient
                    "
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.background.animatedGradient =
                          (e.target as HTMLInputElement).checked;
                        scheduleAutosave();
                      }
                    "
                  />
                  <span>Animate gradient background</span>
                </label>
              </template>

              <template
                v-else-if="
                  editorStore.portfolio.theme.background.type === 'image'
                "
              >
                <BaseInput
                  :model-value="editorStore.portfolio.theme.background.imageUrl"
                  label="External image URL (https://)"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.background.imageUrl = v;
                      scheduleAutosave();
                    }
                  "
                />
                <div class="mp-grid-2">
                  <label class="mp-field-label">
                    <span>Position</span>
                    <select
                      :value="
                        editorStore.portfolio.theme.background.imagePosition
                      "
                      class="mp-select"
                      @change="
                        (e) => {
                          editorStore.portfolio!.theme.background.imagePosition =
                            (e.target as HTMLSelectElement).value as
                              | 'center'
                              | 'top'
                              | 'bottom';
                          scheduleAutosave();
                        }
                      "
                    >
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                      <option value="bottom">Bottom</option>
                    </select>
                  </label>
                  <label class="mp-field-label">
                    <span>Size</span>
                    <select
                      :value="editorStore.portfolio.theme.background.imageSize"
                      class="mp-select"
                      @change="
                        (e) => {
                          editorStore.portfolio!.theme.background.imageSize = (
                            e.target as HTMLSelectElement
                          ).value as 'cover' | 'contain';
                          scheduleAutosave();
                        }
                      "
                    >
                      <option value="cover">Cover</option>
                      <option value="contain">Contain</option>
                    </select>
                  </label>
                </div>
                <ColorField
                  :model-value="
                    editorStore.portfolio.theme.background.overlayColor
                  "
                  label="Overlay color"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.background.overlayColor = v;
                      scheduleAutosave();
                    }
                  "
                />
                <label class="mp-field-label">
                  <span>
                    Overlay opacity ({{
                      editorStore.portfolio.theme.background.overlayOpacity
                    }})
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="0.9"
                    step="0.05"
                    :value="
                      editorStore.portfolio.theme.background.overlayOpacity
                    "
                    @input="
                      (e) => {
                        editorStore.portfolio!.theme.background.overlayOpacity =
                          Number((e.target as HTMLInputElement).value);
                        scheduleAutosave();
                      }
                    "
                  />
                </label>
              </template>

              <template v-else>
                <BaseInput
                  :model-value="editorStore.portfolio.theme.background.videoUrl"
                  label="HTTPS video URL (.mp4 or .webm)"
                  placeholder="https://cdn.example.com/hero.mp4"
                  @update:model-value="
                    (v) => {
                      editorStore.portfolio!.theme.background.videoUrl = v;
                      scheduleAutosave();
                    }
                  "
                />
              </template>
            </div>

            <!-- 6. TYPOGRAPHY TAB -->
            <div v-else-if="activeTab === 'typography'" class="mp-panel__stack">
              <h2>Typography</h2>
              <label class="mp-field-label">
                <span>Font family</span>
                <select
                  :value="editorStore.portfolio.theme.typography.fontFamily"
                  class="mp-select"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.typography.fontFamily = (
                        e.target as HTMLSelectElement
                      ).value as typeof editorStore.portfolio.theme.typography.fontFamily;
                      scheduleAutosave();
                    }
                  "
                >
                  <option value="inter">Inter</option>
                  <option value="plus-jakarta">Plus Jakarta Sans</option>
                  <option value="space-grotesk">Space Grotesk</option>
                  <option value="poppins">Poppins</option>
                  <option value="playfair">Playfair Display (Serif)</option>
                  <option value="jetbrains-mono">JetBrains Mono</option>
                </select>
              </label>
              <div class="mp-grid-2">
                <label class="mp-field-label">
                  <span>Heading size</span>
                  <select
                    :value="editorStore.portfolio.theme.typography.headingSize"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.typography.headingSize = (
                          e.target as HTMLSelectElement
                        ).value as 'sm' | 'md' | 'lg' | 'xl';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                    <option value="xl">Extra Large</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Body size</span>
                  <select
                    :value="editorStore.portfolio.theme.typography.bodySize"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.typography.bodySize = (
                          e.target as HTMLSelectElement
                        ).value as 'sm' | 'md' | 'lg';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Heading weight</span>
                  <select
                    :value="editorStore.portfolio.theme.typography.headingWeight"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.typography.headingWeight =
                          Number((e.target as HTMLSelectElement).value) as
                            | 500
                            | 600
                            | 700
                            | 800;
                        scheduleAutosave();
                      }
                    "
                  >
                    <option :value="500">500</option>
                    <option :value="600">600</option>
                    <option :value="700">700</option>
                    <option :value="800">800</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Text alignment</span>
                  <select
                    :value="editorStore.portfolio.theme.typography.textAlign"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.typography.textAlign = (
                          e.target as HTMLSelectElement
                        ).value as 'left' | 'center';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                  </select>
                </label>
              </div>
            </div>

            <!-- 7. LAYOUT & COMPONENTS TAB -->
            <div v-else-if="activeTab === 'layout'" class="mp-panel__stack">
              <h2>Layout & Components</h2>
              <div class="mp-grid-2">
                <label class="mp-field-label">
                  <span>Content width</span>
                  <select
                    :value="editorStore.portfolio.theme.layout.contentWidth"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.layout.contentWidth = (
                          e.target as HTMLSelectElement
                        ).value as 'narrow' | 'medium' | 'wide' | 'full';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="narrow">Narrow</option>
                    <option value="medium">Medium</option>
                    <option value="wide">Wide</option>
                    <option value="full">Full</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Header style</span>
                  <select
                    :value="editorStore.portfolio.theme.layout.headerStyle"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.layout.headerStyle = (
                          e.target as HTMLSelectElement
                        ).value as 'minimal' | 'sticky' | 'centered' | 'floating';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="sticky">Sticky</option>
                    <option value="floating">Floating Pill</option>
                    <option value="centered">Centered</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Grid columns</span>
                  <select
                    :value="editorStore.portfolio.theme.layout.gridColumns"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.layout.gridColumns = Number(
                          (e.target as HTMLSelectElement).value
                        ) as 1 | 2 | 3;
                        scheduleAutosave();
                      }
                    "
                  >
                    <option :value="1">1 column</option>
                    <option :value="2">2 columns</option>
                    <option :value="3">3 columns</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Card radius</span>
                  <select
                    :value="editorStore.portfolio.theme.layout.cardRadius"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.layout.cardRadius = (
                          e.target as HTMLSelectElement
                        ).value as 'none' | 'sm' | 'md' | 'lg' | 'full';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="none">Square</option>
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Button shape</span>
                  <select
                    :value="editorStore.portfolio.theme.components.buttonShape"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.components.buttonShape = (
                          e.target as HTMLSelectElement
                        ).value as 'sharp' | 'rounded' | 'pill';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="sharp">Sharp</option>
                    <option value="rounded">Rounded</option>
                    <option value="pill">Pill</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Avatar shape</span>
                  <select
                    :value="editorStore.portfolio.theme.components.imageShape"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.components.imageShape = (
                          e.target as HTMLSelectElement
                        ).value as 'square' | 'rounded' | 'circle';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="circle">Circle</option>
                    <option value="rounded">Rounded</option>
                    <option value="square">Square</option>
                  </select>
                </label>
              </div>
              <label class="mp-check-label">
                <input
                  type="checkbox"
                  :checked="editorStore.portfolio.theme.layout.cardBorder"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.layout.cardBorder = (
                        e.target as HTMLInputElement
                      ).checked;
                      scheduleAutosave();
                    }
                  "
                />
                <span>Show card borders</span>
              </label>
            </div>

            <!-- 8. ANIMATIONS TAB -->
            <div v-else-if="activeTab === 'animations'" class="mp-panel__stack">
              <div class="mp-sec-row">
                <h2>Animations</h2>
                <BaseButton variant="secondary" @click="replayKey++">
                  Replay
                </BaseButton>
              </div>
              <label class="mp-check-label">
                <input
                  type="checkbox"
                  :checked="editorStore.portfolio.theme.animations.enabled"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.animations.enabled = (
                        e.target as HTMLInputElement
                      ).checked;
                      scheduleAutosave();
                    }
                  "
                />
                <span>Enable website animations</span>
              </label>

              <div class="mp-grid-2">
                <label class="mp-field-label">
                  <span>Hero entrance</span>
                  <select
                    :value="editorStore.portfolio.theme.animations.heroEntrance"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.animations.heroEntrance = (
                          e.target as HTMLSelectElement
                        ).value as 'none' | 'fade' | 'slide-up' | 'zoom';
                        scheduleAutosave();
                        replayKey++;
                      }
                    "
                  >
                    <option value="none">None</option>
                    <option value="fade">Fade</option>
                    <option value="slide-up">Slide Up</option>
                    <option value="zoom">Zoom</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Scroll reveal</span>
                  <select
                    :value="editorStore.portfolio.theme.animations.sectionReveal"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.animations.sectionReveal = (
                          e.target as HTMLSelectElement
                        ).value as 'none' | 'fade-up' | 'slide-in';
                        scheduleAutosave();
                        replayKey++;
                      }
                    "
                  >
                    <option value="none">None</option>
                    <option value="fade-up">Fade Up</option>
                    <option value="slide-in">Slide In</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>Card hover effect</span>
                  <select
                    :value="editorStore.portfolio.theme.animations.hoverEffect"
                    class="mp-select"
                    @change="
                      (e) => {
                        editorStore.portfolio!.theme.animations.hoverEffect = (
                          e.target as HTMLSelectElement
                        ).value as 'none' | 'lift' | 'glow' | 'scale';
                        scheduleAutosave();
                      }
                    "
                  >
                    <option value="none">None</option>
                    <option value="lift">Lift</option>
                    <option value="glow">Glow</option>
                    <option value="scale">Scale</option>
                  </select>
                </label>
                <label class="mp-field-label">
                  <span>
                    Duration ({{
                      editorStore.portfolio.theme.animations.durationMs
                    }}ms)
                  </span>
                  <input
                    type="range"
                    min="150"
                    max="1200"
                    step="50"
                    :value="editorStore.portfolio.theme.animations.durationMs"
                    @input="
                      (e) => {
                        editorStore.portfolio!.theme.animations.durationMs =
                          Number((e.target as HTMLInputElement).value);
                        scheduleAutosave();
                      }
                    "
                  />
                </label>
              </div>

              <label class="mp-check-label">
                <input
                  type="checkbox"
                  :checked="editorStore.portfolio.theme.animations.staggerCards"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.animations.staggerCards = (
                        e.target as HTMLInputElement
                      ).checked;
                      scheduleAutosave();
                    }
                  "
                />
                <span>Stagger card transitions</span>
              </label>
              <label class="mp-check-label">
                <input
                  type="checkbox"
                  :checked="editorStore.portfolio.theme.animations.floatingHero"
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.animations.floatingHero = (
                        e.target as HTMLInputElement
                      ).checked;
                      scheduleAutosave();
                    }
                  "
                />
                <span>Floating hero avatar</span>
              </label>
              <label class="mp-check-label">
                <input
                  type="checkbox"
                  :checked="
                    editorStore.portfolio.theme.animations.respectReducedMotion
                  "
                  @change="
                    (e) => {
                      editorStore.portfolio!.theme.animations.respectReducedMotion =
                        (e.target as HTMLInputElement).checked;
                      scheduleAutosave();
                    }
                  "
                />
                <span>Respect reduced-motion accessibility setting</span>
              </label>
            </div>

            <!-- 9. IMAGES & ASSETS TAB -->
            <div v-else-if="activeTab === 'assets'" class="mp-panel__stack">
              <h2>Images & Assets</h2>
              <div class="mp-subbox">
                <strong>Hero Profile Photo</strong>
                <div class="mp-asset-row">
                  <label class="mp-file-btn">
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                      :disabled="uploadingAvatar"
                      @change="handleAvatarUpload"
                    />
                    <span>
                      {{ uploadingAvatar ? "Uploading..." : "Upload photo" }}
                    </span>
                  </label>
                  <BaseButton
                    v-if="heroSection?.content.avatarAssetId"
                    variant="ghost"
                    @click="removeAvatar"
                  >
                    Remove
                  </BaseButton>
                </div>
              </div>

              <div class="mp-subbox">
                <strong>Page Background Image</strong>
                <div class="mp-asset-row">
                  <label class="mp-file-btn">
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                      :disabled="uploadingBg"
                      @change="handleBackgroundImageUpload"
                    />
                    <span>
                      {{ uploadingBg ? "Uploading..." : "Upload background" }}
                    </span>
                  </label>
                  <BaseButton
                    v-if="editorStore.portfolio.theme.background.imageAssetId"
                    variant="ghost"
                    @click="removeBackgroundImage"
                  >
                    Remove
                  </BaseButton>
                </div>
              </div>

              <div v-if="projectsSection" class="mp-subbox">
                <strong>Project Images</strong>
                <div
                  v-for="(item, idx) in getItems(projectsSection)"
                  :key="idx"
                  class="mp-asset-row"
                >
                  <span>{{ String(item.name || `Project ${idx + 1}`) }}</span>
                  <label class="mp-file-btn">
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                      :disabled="uploadingProjectIdx === idx"
                      @change="(e) => handleProjectImageUpload(e, item, idx)"
                    />
                    <span>
                      {{
                        uploadingProjectIdx === idx ? "Uploading..." : "Upload"
                      }}
                    </span>
                  </label>
                  <BaseButton
                    v-if="item.imageAssetId"
                    variant="ghost"
                    @click="removeProjectImage(item)"
                  >
                    Remove
                  </BaseButton>
                </div>
              </div>
            </div>

            <!-- 10. AI ASSIST TAB -->
            <div v-else class="mp-panel__stack">
              <h2>AI Writing Assistant</h2>
              <p class="mp-ed-muted">
                AI suggestions are optional and never replace your content
                without your explicit approval.
              </p>

              <p
                v-if="aiStore.notConfigured"
                class="mp-subbox mp-ed-muted"
                role="status"
              >
                AI suggestions are optional and not configured on this server
                (503 AI_NOT_CONFIGURED).
              </p>

              <div class="mp-add-grid">
                <BaseButton
                  variant="secondary"
                  :loading="aiStore.generating"
                  @click="requestAiImprovement('improve_summary')"
                >
                  Improve About
                </BaseButton>
                <BaseButton
                  variant="secondary"
                  :loading="aiStore.generating"
                  @click="requestAiImprovement('improve_grammar')"
                >
                  Fix Grammar
                </BaseButton>
                <BaseButton
                  variant="secondary"
                  :loading="aiStore.generating"
                  @click="requestAiImprovement('recommend_skills')"
                >
                  Recommend Skills
                </BaseButton>
              </div>

              <div
                v-for="sugg in aiStore.suggestions"
                :key="sugg.id"
                class="mp-subbox"
              >
                <strong>{{ sugg.content.action }}</strong>
                <div class="mp-field-label">
                  <span>Original</span>
                  <p class="mp-ed-muted">{{ sugg.content.originalText }}</p>
                </div>
                <label class="mp-field-label">
                  <span>Suggested (editable)</span>
                  <textarea
                    v-model="aiDraftEdits[sugg.id]"
                    rows="3"
                    class="mp-textarea"
                  />
                </label>
                <div
                  v-if="sugg.content.suggestedItems?.length"
                  class="mp-tags"
                >
                  <span
                    v-for="item in sugg.content.suggestedItems"
                    :key="item"
                    class="mp-tag"
                  >
                    {{ item }}
                  </span>
                </div>
                <div class="mp-sec-actions">
                  <BaseButton
                    :loading="aiStore.reviewingId === sugg.id"
                    @click="handleAcceptAiSuggestion(sugg.id)"
                  >
                    Accept & Apply
                  </BaseButton>
                  <BaseButton
                    variant="ghost"
                    :disabled="aiStore.reviewingId === sugg.id"
                    @click="handleRejectAiSuggestion(sugg.id)"
                  >
                    Reject
                  </BaseButton>
                </div>
              </div>
            </div>
          </BaseCard>
        </aside>

        <!-- Center Live Website Canvas -->
        <div class="mp-builder__canvas">
          <PortfolioRenderer
            :title="editorStore.portfolio.title"
            :template-key="editorStore.portfolio.templateKey"
            :theme="editorStore.portfolio.theme"
            :sections="editorStore.portfolio.sections"
            :viewport="viewport"
            :replay-key="replayKey"
          />
        </div>
      </div>
    </div>
  </AppShell>
</template>

<style scoped>
.mp-builder {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-builder__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.mp-builder__bar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mp-builder__title {
  margin: 0 0.25rem;
  font-size: 1.25rem;
}

.mp-vp-group {
  display: inline-flex;
  gap: 0.25rem;
}

.mp-builder__workspace {
  display: grid;
  grid-template-columns: minmax(21rem, 27rem) 1fr;
  gap: 1.25rem;
  align-items: start;
}

.mp-builder__workspace--preview {
  grid-template-columns: 1fr;
}

@media (max-width: 1024px) {
  .mp-builder__workspace {
    grid-template-columns: 1fr;
  }
}

.mp-builder__sidebar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mp-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.mp-tab-btn {
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text-muted);
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.mp-tab-btn--active {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--primary-text);
}

.mp-panel__stack {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.mp-panel__stack h2,
.mp-panel__stack h3 {
  margin: 0;
  font-size: 1.05rem;
}

.mp-field-label {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.8125rem;
  font-weight: 500;
}

.mp-select,
.mp-textarea {
  width: 100%;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text);
  font-family: inherit;
  font-size: 0.875rem;
}

.mp-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.mp-subbox {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.85rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.mp-sec-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.mp-sec-actions {
  display: inline-flex;
  gap: 0.25rem;
}

.mp-check-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.mp-add-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.mp-tpl-choice {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.85rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text);
  cursor: pointer;
}

.mp-tpl-choice span {
  font-size: 0.8125rem;
  color: var(--text-muted);
}

.mp-tpl-choice--active {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.mp-inline-add {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
}

.mp-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.mp-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: var(--surface-subtle);
  font-size: 0.8125rem;
}

.mp-tag button {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.mp-asset-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.mp-file-btn {
  display: inline-flex;
  align-items: center;
  padding: 0.4rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.mp-file-btn input {
  display: none;
}

.mp-ed-error {
  margin: 0;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}

.mp-ed-muted {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.875rem;
}
</style>
