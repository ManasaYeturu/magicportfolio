import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const CsrfTokenResponseSchema = z.object({
  csrfToken: z.string().min(1),
});

export type CsrfTokenResponse = z.infer<typeof CsrfTokenResponseSchema>;

export * from "./auth.js";
export * from "./portfolio.js";
export * from "./import.js";
export * from "./editor.js";
export * from "./ai.js";
export * from "./github.js";
export * from "./export.js";
