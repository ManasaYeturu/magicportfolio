import { z } from "zod";
import { SafeExternalUrlSchema } from "./editor.js";

export const GitHubUsernameSchema = z
  .string()
  .trim()
  .min(1, "GitHub username is required.")
  .max(39, "GitHub username is too long.")
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/,
    "Enter a valid GitHub username."
  );

export const GitHubImportRequestSchema = z.object({
  username: GitHubUsernameSchema,
  portfolioId: z.string().uuid().optional(),
  maxRepos: z.coerce.number().int().min(1).max(12).default(6),
});

export type GitHubImportRequest = z.infer<typeof GitHubImportRequestSchema>;

export const GitHubImportedRepoSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(3000).default(""),
  url: SafeExternalUrlSchema,
  language: z.string().trim().max(64).default(""),
  topics: z.array(z.string().trim().max(64)).max(20).default([]),
  stars: z.number().int().nonnegative().default(0),
});

export type GitHubImportedRepo = z.infer<typeof GitHubImportedRepoSchema>;

export const GitHubImportPreviewSchema = z.object({
  username: z.string(),
  fullName: z.string().default(""),
  bio: z.string().default(""),
  location: z.string().default(""),
  profileUrl: SafeExternalUrlSchema,
  repos: z.array(GitHubImportedRepoSchema).default([]),
});

export type GitHubImportPreview = z.infer<typeof GitHubImportPreviewSchema>;

export const GitHubImportJobResponseSchema = z.object({
  importJobId: z.string().uuid(),
  preview: GitHubImportPreviewSchema,
});

export type GitHubImportJobResponse = z.infer<
  typeof GitHubImportJobResponseSchema
>;

export const ApplyGitHubImportRequestSchema = z.object({
  portfolioId: z.string().uuid(),
  replaceExisting: z.boolean().default(false),
  importProfileInfo: z.boolean().default(true),
  importSkillsFromLanguages: z.boolean().default(true),
  profile: z.object({
    fullName: z.string().trim().max(160).default(""),
    bio: z.string().trim().max(5000).default(""),
    location: z.string().trim().max(160).default(""),
    profileUrl: SafeExternalUrlSchema.default(""),
  }),
  selectedRepos: z.array(GitHubImportedRepoSchema).max(20),
});

export type ApplyGitHubImportRequest = z.infer<
  typeof ApplyGitHubImportRequestSchema
>;
