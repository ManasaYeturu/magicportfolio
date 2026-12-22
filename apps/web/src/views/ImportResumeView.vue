<script setup lang="ts">
import type {
  GitHubImportJobResponse,
  ParsedResumeData,
} from "@magicportfolio/contracts";
import { computed, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppShell from "../components/layout/AppShell.vue";
import BaseButton from "../components/ui/BaseButton.vue";
import BaseCard from "../components/ui/BaseCard.vue";
import BaseInput from "../components/ui/BaseInput.vue";
import ConfirmDialog from "../components/ui/ConfirmDialog.vue";
import { ApiClientError } from "../lib/api";
import { useImportStore } from "../stores/imports";
import { useToastStore } from "../stores/toast";

const MAX_BYTES = 5 * 1024 * 1024;

const route = useRoute();
const router = useRouter();
const importStore = useImportStore();
const toastStore = useToastStore();

const portfolioId = computed(() => String(route.params.portfolioId ?? ""));

const mode = ref<"choose" | "review" | "github-review">("choose");
const uploadError = ref("");
const applyError = ref("");
const replaceExisting = ref(false);
const confirmDiscardOpen = ref(false);
const skillInput = ref("");

const githubUsername = ref("");
const githubError = ref("");
const githubJob = ref<GitHubImportJobResponse | null>(null);
const selectedRepoNames = ref<string[]>([]);
const importProfileInfo = ref(true);
const importSkillsFromLanguages = ref(true);

function createEmptyData(): ParsedResumeData {
  return {
    fullName: "",
    headline: "",
    email: "",
    phone: "",
    location: "",
    summary: "",
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    links: [],
    warnings: [],
  };
}

const formData = reactive<ParsedResumeData>(createEmptyData());

function loadIntoForm(data: ParsedResumeData): void {
  Object.assign(formData, createEmptyData(), {
    ...data,
    skills: [...data.skills],
    experience: data.experience.map((e) => ({ ...e })),
    education: data.education.map((e) => ({ ...e })),
    projects: data.projects.map((p) => ({
      ...p,
      technologies: [...p.technologies],
    })),
    certifications: data.certifications.map((c) => ({ ...c })),
    links: data.links.map((l) => ({ ...l })),
    warnings: [...data.warnings],
  });
}

async function handleFileSelect(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  uploadError.value = "";
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
    uploadError.value = "Only PDF (.pdf) and DOCX (.docx) files are supported.";
    input.value = "";
    return;
  }
  if (file.size > MAX_BYTES) {
    uploadError.value = "Resume file must be 5 MB or smaller.";
    input.value = "";
    return;
  }

  try {
    const job = await importStore.uploadResume(file, portfolioId.value);
    loadIntoForm(job.parsedData ?? createEmptyData());
    mode.value = "review";
    toastStore.push("success", "Resume parsed. Review your details before applying.");
  } catch (error) {
    uploadError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to upload and parse resume.";
  } finally {
    input.value = "";
  }
}

function startManualEntry(): void {
  importStore.clearCurrentJob();
  loadIntoForm(createEmptyData());
  applyError.value = "";
  mode.value = "review";
}

async function handleGitHubFetch(): Promise<void> {
  githubError.value = "";
  if (!githubUsername.value.trim()) {
    githubError.value = "Enter a GitHub username.";
    return;
  }
  try {
    const res = await importStore.fetchGitHubPreview(
      githubUsername.value.trim(),
      portfolioId.value
    );
    githubJob.value = res;
    selectedRepoNames.value = res.preview.repos.map((r) => r.name);
    mode.value = "github-review";
    toastStore.push("success", "GitHub repositories loaded for review.");
  } catch (error) {
    githubError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to fetch GitHub profile.";
  }
}

async function handleApplyGitHub(): Promise<void> {
  if (!githubJob.value) return;
  applyError.value = "";
  const chosen = githubJob.value.preview.repos.filter((r) =>
    selectedRepoNames.value.includes(r.name)
  );
  try {
    const result = await importStore.applyGitHubImport(
      githubJob.value.importJobId,
      {
        portfolioId: portfolioId.value,
        replaceExisting: replaceExisting.value,
        importProfileInfo: importProfileInfo.value,
        importSkillsFromLanguages: importSkillsFromLanguages.value,
        profile: {
          fullName: githubJob.value.preview.fullName,
          bio: githubJob.value.preview.bio,
          location: githubJob.value.preview.location,
          profileUrl: githubJob.value.preview.profileUrl,
        },
        selectedRepos: chosen,
      }
    );
    toastStore.push(
      "success",
      `GitHub import applied (${result.sectionsUpdated} section(s) updated).`
    );
    await router.push("/dashboard");
  } catch (error) {
    applyError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to apply GitHub import.";
  }
}

function addSkill(): void {
  const trimmed = skillInput.value.trim();
  if (!trimmed) return;
  if (!formData.skills.includes(trimmed)) {
    formData.skills.push(trimmed);
  }
  skillInput.value = "";
}

function removeSkill(index: number): void {
  formData.skills.splice(index, 1);
}

function addExperience(): void {
  formData.experience.push({
    company: "",
    role: "",
    period: "",
    location: "",
    description: "",
  });
}

function addEducation(): void {
  formData.education.push({
    institution: "",
    degree: "",
    period: "",
    details: "",
  });
}

function addProject(): void {
  formData.projects.push({
    name: "",
    description: "",
    url: "",
    technologies: [],
  });
}

function addCertification(): void {
  formData.certifications.push({
    name: "",
    issuer: "",
    date: "",
  });
}

function addLink(): void {
  formData.links.push({
    label: "",
    url: "",
  });
}

async function handleApply(): Promise<void> {
  applyError.value = "";
  try {
    const payload = {
      portfolioId: portfolioId.value,
      replaceExisting: replaceExisting.value,
      data: { ...formData, warnings: [] },
    };

    const result = importStore.currentJob
      ? await importStore.applyImport(importStore.currentJob.id, payload)
      : await importStore.applyManualProfile(payload);

    toastStore.push(
      "success",
      `Profile applied (${result.sectionsUpdated} section(s) updated).`
    );
    await router.push("/dashboard");
  } catch (error) {
    applyError.value =
      error instanceof ApiClientError
        ? error.message
        : "Unable to apply profile data.";
  }
}

async function handleConfirmDiscard(): Promise<void> {
  if (importStore.currentJob) {
    await importStore.discardImport(importStore.currentJob.id);
    toastStore.push("info", "Import discarded and uploaded file removed.");
  }
  confirmDiscardOpen.value = false;
  mode.value = "choose";
}
</script>

<template>
  <AppShell>
    <div class="mp-import">
      <div class="mp-import__header">
        <div>
          <h1 class="mp-import__title">Import resume or enter details</h1>
          <p class="mp-import__subtitle">
            Upload a PDF or DOCX resume to extract your details, or enter them
            manually. Nothing is saved until you review and approve.
          </p>
        </div>
        <BaseButton variant="secondary" @click="router.push('/dashboard')">
          Back to Dashboard
        </BaseButton>
      </div>

      <div v-if="mode === 'choose'" class="mp-import__choices">
        <BaseCard class="mp-choice-card">
          <h2>Upload Resume (PDF or DOCX)</h2>
          <p class="mp-muted">
            Maximum file size: 5 MB. Uploaded files are stored privately and
            never executed.
          </p>
          <p v-if="uploadError" class="mp-error" role="alert">
            {{ uploadError }}
          </p>
          <label class="mp-upload-box">
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              :disabled="importStore.uploading"
              @change="handleFileSelect"
            />
            <span>
              {{
                importStore.uploading
                  ? "Uploading and parsing resume..."
                  : "Choose a .pdf or .docx file"
              }}
            </span>
          </label>
        </BaseCard>

        <BaseCard class="mp-choice-card">
          <h2>Import from GitHub</h2>
          <p class="mp-muted">
            Import public repositories, languages, and your GitHub profile link.
          </p>
          <p v-if="githubError" class="mp-error" role="alert">
            {{ githubError }}
          </p>
          <div class="mp-skill-add">
            <BaseInput
              v-model="githubUsername"
              label="GitHub username"
              placeholder="octocat"
            />
            <BaseButton
              :loading="importStore.uploading"
              @click="handleGitHubFetch"
            >
              Fetch
            </BaseButton>
          </div>
        </BaseCard>

        <BaseCard class="mp-choice-card">
          <h2>Manual Entry</h2>
          <p class="mp-muted">
            Prefer to type your details directly? Start with a clean structured
            profile form.
          </p>
          <BaseButton variant="secondary" @click="startManualEntry">
            Enter details manually
          </BaseButton>
        </BaseCard>
      </div>

      <form
        v-else-if="mode === 'github-review' && githubJob"
        class="mp-review"
        @submit.prevent="handleApplyGitHub"
      >
        <p v-if="applyError" class="mp-error" role="alert">
          {{ applyError }}
        </p>

        <BaseCard class="mp-review-section">
          <h2>Review GitHub Repositories ({{ githubJob.preview.username }})</h2>
          <label class="mp-checkbox">
            <input v-model="importProfileInfo" type="checkbox" />
            <span>Add GitHub profile link</span>
          </label>
          <label class="mp-checkbox">
            <input v-model="importSkillsFromLanguages" type="checkbox" />
            <span>Import repository languages as skills</span>
          </label>

          <div
            v-for="repo in githubJob.preview.repos"
            :key="repo.name"
            class="mp-subitem"
          >
            <label class="mp-checkbox">
              <input
                v-model="selectedRepoNames"
                type="checkbox"
                :value="repo.name"
              />
              <strong>{{ repo.name }}</strong>
              <span v-if="repo.language" class="mp-muted">
                ({{ repo.language }})
              </span>
            </label>
            <p v-if="repo.description" class="mp-muted">
              {{ repo.description }}
            </p>
          </div>
        </BaseCard>

        <BaseCard class="mp-apply-bar">
          <label class="mp-checkbox">
            <input v-model="replaceExisting" type="checkbox" />
            <span>Replace existing sections</span>
          </label>
          <div class="mp-btn-row">
            <BaseButton variant="secondary" @click="mode = 'choose'">
              Back
            </BaseButton>
            <BaseButton type="submit" :loading="importStore.applying">
              Apply Selected to Portfolio
            </BaseButton>
          </div>
        </BaseCard>
      </form>

      <form v-else class="mp-review" @submit.prevent="handleApply">
        <BaseCard v-if="formData.warnings.length > 0" class="mp-warning-card">
          <p v-for="w in formData.warnings" :key="w" class="mp-warning-text">
            {{ w }}
          </p>
        </BaseCard>

        <p v-if="applyError" class="mp-error" role="alert">
          {{ applyError }}
        </p>

        <BaseCard class="mp-review-section">
          <h2>Personal Information</h2>
          <div class="mp-grid-2">
            <BaseInput v-model="formData.fullName" label="Full name" />
            <BaseInput v-model="formData.headline" label="Headline / Title" />
            <BaseInput v-model="formData.email" label="Email" type="email" />
            <BaseInput v-model="formData.phone" label="Phone" />
            <BaseInput v-model="formData.location" label="Location" />
          </div>
          <label class="mp-textarea-label">
            <span>Professional Summary</span>
            <textarea v-model="formData.summary" rows="4" class="mp-textarea" />
          </label>
        </BaseCard>

        <BaseCard class="mp-review-section">
          <h2>Skills</h2>
          <div class="mp-skill-add">
            <BaseInput
              v-model="skillInput"
              label="Add skill"
              placeholder="TypeScript"
              @keydown.enter.prevent="addSkill"
            />
            <BaseButton variant="secondary" @click="addSkill">Add</BaseButton>
          </div>
          <div v-if="formData.skills.length > 0" class="mp-skill-tags">
            <span
              v-for="(skill, idx) in formData.skills"
              :key="`${skill}-${idx}`"
              class="mp-tag"
            >
              {{ skill }}
              <button
                type="button"
                class="mp-tag__remove"
                aria-label="Remove skill"
                @click="removeSkill(idx)"
              >
                ×
              </button>
            </span>
          </div>
        </BaseCard>

        <BaseCard class="mp-review-section">
          <div class="mp-section-head">
            <h2>Experience</h2>
            <BaseButton variant="secondary" @click="addExperience">
              Add experience
            </BaseButton>
          </div>
          <div
            v-for="(item, idx) in formData.experience"
            :key="idx"
            class="mp-subitem"
          >
            <div class="mp-grid-2">
              <BaseInput v-model="item.role" label="Role" />
              <BaseInput v-model="item.company" label="Company" />
              <BaseInput v-model="item.period" label="Period" />
              <BaseInput v-model="item.location" label="Location" />
            </div>
            <label class="mp-textarea-label">
              <span>Description</span>
              <textarea v-model="item.description" rows="3" class="mp-textarea" />
            </label>
            <BaseButton
              variant="ghost"
              @click="formData.experience.splice(idx, 1)"
            >
              Remove
            </BaseButton>
          </div>
        </BaseCard>

        <BaseCard class="mp-review-section">
          <div class="mp-section-head">
            <h2>Education</h2>
            <BaseButton variant="secondary" @click="addEducation">
              Add education
            </BaseButton>
          </div>
          <div
            v-for="(item, idx) in formData.education"
            :key="idx"
            class="mp-subitem"
          >
            <div class="mp-grid-2">
              <BaseInput v-model="item.institution" label="Institution" />
              <BaseInput v-model="item.degree" label="Degree" />
              <BaseInput v-model="item.period" label="Period" />
            </div>
            <BaseButton
              variant="ghost"
              @click="formData.education.splice(idx, 1)"
            >
              Remove
            </BaseButton>
          </div>
        </BaseCard>

        <BaseCard class="mp-review-section">
          <div class="mp-section-head">
            <h2>Projects</h2>
            <BaseButton variant="secondary" @click="addProject">
              Add project
            </BaseButton>
          </div>
          <div
            v-for="(item, idx) in formData.projects"
            :key="idx"
            class="mp-subitem"
          >
            <div class="mp-grid-2">
              <BaseInput v-model="item.name" label="Project name" />
              <BaseInput v-model="item.url" label="URL" />
            </div>
            <label class="mp-textarea-label">
              <span>Description</span>
              <textarea v-model="item.description" rows="2" class="mp-textarea" />
            </label>
            <BaseButton
              variant="ghost"
              @click="formData.projects.splice(idx, 1)"
            >
              Remove
            </BaseButton>
          </div>
        </BaseCard>

        <BaseCard class="mp-review-section">
          <div class="mp-section-head">
            <h2>Certifications & Links</h2>
            <div class="mp-btn-row">
              <BaseButton variant="secondary" @click="addCertification">
                Add certification
              </BaseButton>
              <BaseButton variant="secondary" @click="addLink">
                Add link
              </BaseButton>
            </div>
          </div>
          <div
            v-for="(cert, idx) in formData.certifications"
            :key="`cert-${idx}`"
            class="mp-subitem"
          >
            <div class="mp-grid-2">
              <BaseInput v-model="cert.name" label="Certification" />
              <BaseInput v-model="cert.issuer" label="Issuer" />
            </div>
            <BaseButton
              variant="ghost"
              @click="formData.certifications.splice(idx, 1)"
            >
              Remove
            </BaseButton>
          </div>
          <div
            v-for="(link, idx) in formData.links"
            :key="`link-${idx}`"
            class="mp-subitem"
          >
            <div class="mp-grid-2">
              <BaseInput v-model="link.label" label="Label" />
              <BaseInput v-model="link.url" label="URL" />
            </div>
            <BaseButton
              variant="ghost"
              @click="formData.links.splice(idx, 1)"
            >
              Remove
            </BaseButton>
          </div>
        </BaseCard>

        <BaseCard class="mp-apply-bar">
          <label class="mp-checkbox">
            <input v-model="replaceExisting" type="checkbox" />
            <span>
              Replace existing portfolio sections (leave unchecked to preserve
              existing sections)
            </span>
          </label>
          <div class="mp-btn-row">
            <BaseButton
              variant="danger"
              :disabled="importStore.applying"
              @click="confirmDiscardOpen = true"
            >
              Discard
            </BaseButton>
            <BaseButton type="submit" :loading="importStore.applying">
              Apply to Portfolio
            </BaseButton>
          </div>
        </BaseCard>
      </form>
    </div>

    <ConfirmDialog
      :open="confirmDiscardOpen"
      title="Discard imported data?"
      description="This will discard your unsaved changes and delete any uploaded resume file."
      confirm-label="Discard"
      @cancel="confirmDiscardOpen = false"
      @confirm="handleConfirmDiscard"
    />
  </AppShell>
</template>

<style scoped>
.mp-import {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.mp-import__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-import__title {
  margin: 0 0 0.25rem;
  font-size: 1.5rem;
}

.mp-import__subtitle,
.mp-muted {
  margin: 0;
  color: var(--text-muted);
}

.mp-import__choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1rem;
}

.mp-choice-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mp-choice-card h2 {
  margin: 0;
  font-size: 1.125rem;
}

.mp-upload-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  border: 2px dashed var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  font-weight: 500;
}

.mp-upload-box input {
  display: none;
}

.mp-review {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-review-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-review-section h2 {
  margin: 0;
  font-size: 1.125rem;
}

.mp-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}

.mp-textarea-label {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  font-size: 0.875rem;
  font-weight: 500;
}

.mp-textarea {
  width: 100%;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--text);
  font-family: inherit;
  font-size: 0.9375rem;
}

.mp-skill-add {
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
}

.mp-skill-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.mp-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: var(--surface-subtle);
  font-size: 0.8125rem;
}

.mp-tag__remove {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 0;
}

.mp-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.mp-subitem {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.mp-apply-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-checkbox {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
}

.mp-btn-row {
  display: flex;
  gap: 0.5rem;
}

.mp-warning-card {
  border-left: 4px solid var(--warning);
}

.mp-warning-text {
  margin: 0;
  color: var(--warning);
  font-size: 0.875rem;
}

.mp-error {
  margin: 0;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.1);
  color: var(--danger);
  font-size: 0.875rem;
}
</style>
