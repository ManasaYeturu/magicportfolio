import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const rootEnvPath = fileURLToPath(
  new URL("../../../../.env", import.meta.url)
);
dotenv.config({ path: rootEnvPath });
dotenv.config();

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  WEB_ORIGIN: z
    .string()
    .url()
    .refine((value) => {
      const parsed = new URL(value);
      return parsed.origin === value && (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    }, "WEB_ORIGIN must be an exact HTTPS origin, or an HTTP localhost origin"),
  DATABASE_URL: z
    .string()
    .url()
    .refine(
      (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "DATABASE_URL must use PostgreSQL"
    ),
  CSRF_SECRET: z.string().min(32, "CSRF_SECRET must contain at least 32 characters"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  APP_URL: z.string().url().optional(),
  AI_API_KEY: z.string().trim().min(1).optional(),
  AI_BASE_URL: z
    .string()
    .url()
    .refine(
      (value) => new URL(value).protocol === "https:",
      "AI_BASE_URL must use HTTPS"
    )
    .default("https://api.openai.com/v1"),
  AI_MODEL: z.string().trim().min(1).max(100).default("gpt-4o-mini"),
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  EMAIL_FROM: z.string().trim().min(1).optional(),
});

const parsed = EnvironmentSchema.safeParse(process.env);

if (!parsed.success) {
  const errors = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment configuration:\n${errors}`);
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  apiPort: parsed.data.PORT ?? parsed.data.API_PORT,
  webOrigin: parsed.data.WEB_ORIGIN,
  appUrl: parsed.data.APP_URL ?? parsed.data.WEB_ORIGIN,
  databaseUrl: parsed.data.DATABASE_URL,
  csrfSecret: parsed.data.CSRF_SECRET,
  sessionTtlDays: parsed.data.SESSION_TTL_DAYS,
  isProduction: parsed.data.NODE_ENV === "production",
  aiApiKey: parsed.data.AI_API_KEY,
  aiBaseUrl: parsed.data.AI_BASE_URL,
  aiModel: parsed.data.AI_MODEL,
  smtpHost: parsed.data.SMTP_HOST,
  smtpPort: parsed.data.SMTP_PORT,
  smtpSecure: parsed.data.SMTP_SECURE,
  smtpUser: parsed.data.SMTP_USER,
  smtpPass: parsed.data.SMTP_PASS,
  emailFrom:
    parsed.data.EMAIL_FROM ??
    parsed.data.SMTP_USER ??
    "MagicPortfolio <no-reply@magicportfolio.local>",
};

export function isAllowedWebOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  if (origin === env.webOrigin) return true;
  if (env.isProduction) return false;

  try {
    const configured = new URL(env.webOrigin);
    const incoming = new URL(origin);
    const loopbackHosts = new Set(["localhost", "127.0.0.1"]);
    if (!loopbackHosts.has(incoming.hostname)) {
      return false;
    }

    const matchesWebPort =
      configured.protocol === incoming.protocol &&
      configured.port === incoming.port &&
      loopbackHosts.has(configured.hostname);

    const matchesApiPort =
      incoming.protocol === "http:" &&
      incoming.port === String(env.apiPort);

    return matchesWebPort || matchesApiPort;
  } catch {
    return false;
  }
}
