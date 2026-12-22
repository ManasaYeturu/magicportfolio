import { z } from "zod";

export const ExportFormatSchema = z.enum(["PDF", "HTML", "ZIP"]);
export type ExportFormat = z.infer<typeof ExportFormatSchema>;

export const ExportStatusSchema = z.enum([
  "QUEUED",
  "PROCESSING",
  "READY",
  "FAILED",
  "EXPIRED",
]);
export type ExportStatus = z.infer<typeof ExportStatusSchema>;

export const CreateExportRequestSchema = z.object({
  format: ExportFormatSchema,
});
export type CreateExportRequest = z.infer<typeof CreateExportRequestSchema>;

export const ExportJobSummarySchema = z.object({
  id: z.string().uuid(),
  portfolioId: z.string().uuid(),
  format: ExportFormatSchema,
  status: ExportStatusSchema,
  errorCode: z.string().nullable(),
  expiresAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  downloadUrl: z.string().nullable(),
});
export type ExportJobSummary = z.infer<typeof ExportJobSummarySchema>;

export const ExportJobResponseSchema = z.object({
  exportJob: ExportJobSummarySchema,
});
export type ExportJobResponse = z.infer<typeof ExportJobResponseSchema>;

export const ExportListResponseSchema = z.object({
  exports: z.array(ExportJobSummarySchema),
});
export type ExportListResponse = z.infer<typeof ExportListResponseSchema>;
