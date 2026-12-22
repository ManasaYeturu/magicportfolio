import { z } from "zod";

export const PortfolioStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);

export type PortfolioStatus = z.infer<typeof PortfolioStatusSchema>;

export const PortfolioSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Slug must be at least 3 characters.")
  .max(80, "Slug must be at most 80 characters.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug can only contain lowercase letters, numbers, and hyphens."
  );

export const PortfolioTitleSchema = z
  .string()
  .trim()
  .min(1, "Portfolio title is required.")
  .max(160, "Portfolio title must be at most 160 characters.");

export const CreatePortfolioRequestSchema = z.object({
  title: PortfolioTitleSchema,
  slug: PortfolioSlugSchema.optional(),
  templateKey: z.string().trim().min(1).max(64).optional(),
});

export type CreatePortfolioRequest = z.infer<
  typeof CreatePortfolioRequestSchema
>;

export const UpdatePortfolioRequestSchema = z
  .object({
    title: PortfolioTitleSchema.optional(),
    slug: PortfolioSlugSchema.optional(),
  })
  .refine((data) => data.title !== undefined || data.slug !== undefined, {
    message: "At least one field (title or slug) must be provided.",
  });

export type UpdatePortfolioRequest = z.infer<
  typeof UpdatePortfolioRequestSchema
>;

export const PortfolioSummarySchema = z.object({
  id: z.string().uuid(),
  title: z.string().nullable(),
  slug: z.string(),
  status: PortfolioStatusSchema,
  templateKey: z.string().nullable(),
  version: z.number().int(),
  publishedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type PortfolioSummary = z.infer<typeof PortfolioSummarySchema>;

export const PortfolioStatsSchema = z.object({
  total: z.number().int().nonnegative(),
  drafts: z.number().int().nonnegative(),
  published: z.number().int().nonnegative(),
});

export type PortfolioStats = z.infer<typeof PortfolioStatsSchema>;

export const PortfolioResponseSchema = z.object({
  portfolio: PortfolioSummarySchema,
});

export type PortfolioResponse = z.infer<typeof PortfolioResponseSchema>;

export const PortfolioListResponseSchema = z.object({
  portfolios: z.array(PortfolioSummarySchema),
  stats: PortfolioStatsSchema,
});

export type PortfolioListResponse = z.infer<typeof PortfolioListResponseSchema>;
