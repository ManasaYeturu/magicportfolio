import { z } from "zod";

export const ImportSourceSchema = z.enum([
  "RESUME_PDF",
  "RESUME_DOCX",
  "GITHUB",
]);

export type ImportSource = z.infer<typeof ImportSourceSchema>;

export const ImportStatusSchema = z.enum([
  "UPLOADED",
  "PROCESSING",
  "READY_FOR_REVIEW",
  "APPLIED",
  "FAILED",
  "DISCARDED",
]);

export type ImportStatus = z.infer<typeof ImportStatusSchema>;

export const ResumeExperienceItemSchema = z.object({
  company: z.string().trim().max(160).default(""),
  role: z.string().trim().max(160).default(""),
  period: z.string().trim().max(100).default(""),
  location: z.string().trim().max(120).default(""),
  description: z.string().trim().max(4000).default(""),
});

export type ResumeExperienceItem = z.infer<typeof ResumeExperienceItemSchema>;

export const ResumeEducationItemSchema = z.object({
  institution: z.string().trim().max(160).default(""),
  degree: z.string().trim().max(160).default(""),
  period: z.string().trim().max(100).default(""),
  details: z.string().trim().max(2000).default(""),
});

export type ResumeEducationItem = z.infer<typeof ResumeEducationItemSchema>;

export const ResumeProjectItemSchema = z.object({
  name: z.string().trim().max(160).default(""),
  description: z.string().trim().max(3000).default(""),
  url: z.string().trim().max(500).default(""),
  technologies: z.array(z.string().trim().max(64)).max(30).default([]),
});

export type ResumeProjectItem = z.infer<typeof ResumeProjectItemSchema>;

export const ResumeCertificationItemSchema = z.object({
  name: z.string().trim().max(160).default(""),
  issuer: z.string().trim().max(160).default(""),
  date: z.string().trim().max(64).default(""),
});

export type ResumeCertificationItem = z.infer<
  typeof ResumeCertificationItemSchema
>;

export const ResumeLinkItemSchema = z.object({
  label: z.string().trim().max(64).default(""),
  url: z.string().trim().max(500).default(""),
});

export type ResumeLinkItem = z.infer<typeof ResumeLinkItemSchema>;

export const ParsedResumeDataSchema = z.object({
  fullName: z.string().trim().max(160).default(""),
  headline: z.string().trim().max(200).default(""),
  email: z.string().trim().max(320).default(""),
  phone: z.string().trim().max(64).default(""),
  location: z.string().trim().max(160).default(""),
  summary: z.string().trim().max(5000).default(""),
  skills: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  experience: z.array(ResumeExperienceItemSchema).max(50).default([]),
  education: z.array(ResumeEducationItemSchema).max(30).default([]),
  projects: z.array(ResumeProjectItemSchema).max(50).default([]),
  certifications: z.array(ResumeCertificationItemSchema).max(40).default([]),
  links: z.array(ResumeLinkItemSchema).max(20).default([]),
  warnings: z.array(z.string()).max(20).default([]),
});

export type ParsedResumeData = z.infer<typeof ParsedResumeDataSchema>;

export const ImportJobSummarySchema = z.object({
  id: z.string().uuid(),
  portfolioId: z.string().uuid().nullable(),
  source: ImportSourceSchema,
  status: ImportStatusSchema,
  originalName: z.string().nullable(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().int().nullable(),
  parsedData: ParsedResumeDataSchema.nullable(),
  errorCode: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ImportJobSummary = z.infer<typeof ImportJobSummarySchema>;

export const ImportJobResponseSchema = z.object({
  importJob: ImportJobSummarySchema,
});

export type ImportJobResponse = z.infer<typeof ImportJobResponseSchema>;

export const ApplyImportRequestSchema = z.object({
  portfolioId: z.string().uuid(),
  replaceExisting: z.boolean().default(false),
  data: ParsedResumeDataSchema,
});

export type ApplyImportRequest = z.infer<typeof ApplyImportRequestSchema>;

export const ManualPortfolioProfileRequestSchema = z.object({
  portfolioId: z.string().uuid(),
  replaceExisting: z.boolean().default(false),
  data: ParsedResumeDataSchema,
});

export type ManualPortfolioProfileRequest = z.infer<
  typeof ManualPortfolioProfileRequestSchema
>;

export const ApplyImportResponseSchema = z.object({
  portfolioId: z.string().uuid(),
  sectionsUpdated: z.number().int().nonnegative(),
  importJobId: z.string().uuid().optional(),
});

export type ApplyImportResponse = z.infer<typeof ApplyImportResponseSchema>;
