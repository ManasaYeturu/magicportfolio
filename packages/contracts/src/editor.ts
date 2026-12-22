import { z } from "zod";
import {
  ResumeCertificationItemSchema,
  ResumeEducationItemSchema,
  ResumeExperienceItemSchema,
  ResumeLinkItemSchema,
} from "./import.js";
import {
  PortfolioSlugSchema,
  PortfolioStatusSchema,
  PortfolioTitleSchema,
} from "./portfolio.js";

export const HexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code (e.g. #4f46e5).");

export const SafeExternalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "URL must start with http:// or https://" }
  );

const ALLOWED_VIDEO_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "vimeo.com",
  "player.vimeo.com",
]);

export const SafeVideoUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:") return false;
        const lowerPath = parsed.pathname.toLowerCase();
        if (lowerPath.endsWith(".mp4") || lowerPath.endsWith(".webm")) {
          return true;
        }
        return ALLOWED_VIDEO_HOSTS.has(parsed.hostname.toLowerCase());
      } catch {
        return false;
      }
    },
    {
      message:
        "Video URL must be HTTPS (.mp4, .webm, YouTube, or Vimeo).",
    }
  );

// --- Website Section Content Schemas ---

export const HeroSectionContentSchema = z.object({
  fullName: z.string().trim().max(160).default(""),
  headline: z.string().trim().max(200).default(""),
  tagline: z.string().trim().max(400).default(""),
  ctaPrimaryLabel: z.string().trim().max(60).default("View Projects"),
  ctaPrimaryTarget: z.string().trim().max(100).default("#projects"),
  ctaSecondaryLabel: z.string().trim().max(60).default("Contact Me"),
  ctaSecondaryTarget: z.string().trim().max(100).default("#contact"),
  availabilityBadge: z.string().trim().max(80).default(""),
  email: z.string().trim().max(320).default(""),
  phone: z.string().trim().max(64).default(""),
  location: z.string().trim().max(160).default(""),
  avatarAssetId: z.string().uuid().nullable().optional(),
});

export type HeroSectionContent = z.infer<typeof HeroSectionContentSchema>;

// Legacy alias preserved for backward compatibility
export const PersonalSectionContentSchema = HeroSectionContentSchema;
export type PersonalSectionContent = HeroSectionContent;

export const AboutSectionContentSchema = z.object({
  text: z.string().trim().max(5000).default(""),
  highlights: z.array(z.string().trim().max(160)).max(10).default([]),
});

export type AboutSectionContent = z.infer<typeof AboutSectionContentSchema>;

export const SummarySectionContentSchema = AboutSectionContentSchema;

export const SkillsSectionContentSchema = z.object({
  items: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
});

export const ExperienceSectionContentSchema = z.object({
  items: z.array(ResumeExperienceItemSchema).max(50).default([]),
});

export const EducationSectionContentSchema = z.object({
  items: z.array(ResumeEducationItemSchema).max(30).default([]),
});

export const EditorProjectItemSchema = z.object({
  name: z.string().trim().max(160).default(""),
  description: z.string().trim().max(3000).default(""),
  url: SafeExternalUrlSchema.default(""),
  technologies: z.array(z.string().trim().max(64)).max(30).default([]),
  imageAssetId: z.string().uuid().nullable().optional(),
});

export type EditorProjectItem = z.infer<typeof EditorProjectItemSchema>;

export const ProjectsSectionContentSchema = z.object({
  items: z.array(EditorProjectItemSchema).max(50).default([]),
});

export const ServiceItemSchema = z.object({
  title: z.string().trim().max(120).default(""),
  description: z.string().trim().max(1000).default(""),
  priceLabel: z.string().trim().max(60).default(""),
});

export const ServicesSectionContentSchema = z.object({
  items: z.array(ServiceItemSchema).max(20).default([]),
});

export const AchievementItemSchema = z.object({
  title: z.string().trim().max(160).default(""),
  metric: z.string().trim().max(60).default(""),
  description: z.string().trim().max(600).default(""),
  date: z.string().trim().max(60).default(""),
});

export const AchievementsSectionContentSchema = z.object({
  items: z.array(AchievementItemSchema).max(30).default([]),
});

export const CertificationsSectionContentSchema = z.object({
  items: z.array(ResumeCertificationItemSchema).max(40).default([]),
});

export const TestimonialItemSchema = z.object({
  author: z.string().trim().max(120).default(""),
  role: z.string().trim().max(120).default(""),
  quote: z.string().trim().max(1200).default(""),
});

export const TestimonialsSectionContentSchema = z.object({
  items: z.array(TestimonialItemSchema).max(20).default([]),
});

export const ContactSectionContentSchema = z.object({
  heading: z.string().trim().max(160).default("Let's work together"),
  subheading: z.string().trim().max(500).default(""),
  email: z.string().trim().max(320).default(""),
  phone: z.string().trim().max(64).default(""),
  location: z.string().trim().max(160).default(""),
  ctaLabel: z.string().trim().max(60).default("Send Email"),
});

export const LinksSectionContentSchema = z.object({
  items: z
    .array(
      ResumeLinkItemSchema.extend({
        url: SafeExternalUrlSchema.default(""),
      })
    )
    .max(20)
    .default([]),
});

// --- Section Keys, Normalization & Per-Section Settings ---

export const WebsiteSectionKeySchema = z.enum([
  "hero",
  "about",
  "skills",
  "experience",
  "education",
  "projects",
  "services",
  "achievements",
  "certifications",
  "testimonials",
  "contact",
  "links",
]);

export type WebsiteSectionKey = z.infer<typeof WebsiteSectionKeySchema>;

export const SectionKeySchema = z.enum([
  "hero",
  "about",
  "personal",
  "summary",
  "skills",
  "experience",
  "education",
  "projects",
  "services",
  "achievements",
  "certifications",
  "testimonials",
  "contact",
  "links",
]);

export type SectionKey = z.infer<typeof SectionKeySchema>;

export function normalizeSectionKey(key: SectionKey): WebsiteSectionKey {
  if (key === "personal") return "hero";
  if (key === "summary") return "about";
  return key;
}

export const SectionSettingsSchema = z.object({
  backgroundType: z.enum(["inherit", "solid", "gradient"]).default("inherit"),
  backgroundColor: HexColorSchema.default("#ffffff"),
  gradientFrom: HexColorSchema.default("#4f46e5"),
  gradientTo: HexColorSchema.default("#0ea5e9"),
  padding: z.enum(["compact", "normal", "relaxed"]).default("normal"),
  layoutVariant: z
    .enum(["default", "centered", "split", "grid"])
    .default("default"),
});

export type SectionSettings = z.infer<typeof SectionSettingsSchema>;

export const PortfolioSectionDtoSchema = z.object({
  key: SectionKeySchema,
  title: z.string().trim().min(1).max(160),
  position: z.number().int().min(0).max(50),
  visible: z.boolean(),
  content: z.record(z.unknown()),
  settings: SectionSettingsSchema.optional(),
});

export type PortfolioSectionDto = z.infer<typeof PortfolioSectionDtoSchema>;

// --- Visual Website Theme Configuration ---

export const ThemeColorsSchema = z.object({
  pageBg: HexColorSchema.default("#f8fafc"),
  surfaceBg: HexColorSchema.default("#ffffff"),
  primary: HexColorSchema.default("#4f46e5"),
  secondary: HexColorSchema.default("#0ea5e9"),
  accent: HexColorSchema.default("#4f46e5"),
  headingText: HexColorSchema.default("#0f172a"),
  bodyText: HexColorSchema.default("#334155"),
  buttonBg: HexColorSchema.default("#4f46e5"),
  buttonText: HexColorSchema.default("#ffffff"),
  border: HexColorSchema.default("#e2e8f0"),
});

export type ThemeColors = z.infer<typeof ThemeColorsSchema>;

export const GradientStopSchema = z.object({
  color: HexColorSchema,
  position: z.number().min(0).max(100),
});

export const ThemeBackgroundSchema = z.object({
  type: z.enum(["solid", "gradient", "image", "video"]).default("solid"),
  solidColor: HexColorSchema.default("#f8fafc"),
  gradientAngle: z.number().min(0).max(360).default(135),
  gradientStops: z
    .array(GradientStopSchema)
    .min(2)
    .max(5)
    .default([
      { color: "#4f46e5", position: 0 },
      { color: "#0ea5e9", position: 100 },
    ]),
  animatedGradient: z.boolean().default(false),
  imageAssetId: z.string().uuid().nullable().default(null),
  imageUrl: SafeExternalUrlSchema.default(""),
  imagePosition: z.enum(["center", "top", "bottom"]).default("center"),
  imageSize: z.enum(["cover", "contain"]).default("cover"),
  overlayColor: HexColorSchema.default("#0f172a"),
  overlayOpacity: z.number().min(0).max(0.9).default(0.45),
  videoUrl: SafeVideoUrlSchema.default(""),
});

export type ThemeBackground = z.infer<typeof ThemeBackgroundSchema>;

export const ThemeTypographySchema = z.object({
  fontFamily: z
    .enum([
      "inter",
      "plus-jakarta",
      "space-grotesk",
      "playfair",
      "jetbrains-mono",
      "poppins",
    ])
    .default("inter"),
  headingSize: z.enum(["sm", "md", "lg", "xl"]).default("lg"),
  bodySize: z.enum(["sm", "md", "lg"]).default("md"),
  headingWeight: z
    .union([z.literal(500), z.literal(600), z.literal(700), z.literal(800)])
    .default(700),
  lineHeight: z
    .union([z.literal(1.4), z.literal(1.6), z.literal(1.8)])
    .default(1.6),
  textAlign: z.enum(["left", "center"]).default("left"),
});

export type ThemeTypography = z.infer<typeof ThemeTypographySchema>;

export const ThemeLayoutSchema = z.object({
  contentWidth: z
    .enum(["narrow", "medium", "wide", "full"])
    .default("wide"),
  sectionSpacing: z
    .enum(["compact", "normal", "relaxed"])
    .default("normal"),
  containerPadding: z.enum(["sm", "md", "lg"]).default("md"),
  gridColumns: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .default(2),
  cardRadius: z
    .enum(["none", "sm", "md", "lg", "full"])
    .default("md"),
  cardShadow: z.enum(["none", "sm", "md", "lg"]).default("sm"),
  cardBorder: z.boolean().default(true),
  headerStyle: z
    .enum(["minimal", "sticky", "centered", "floating"])
    .default("sticky"),
});

export type ThemeLayout = z.infer<typeof ThemeLayoutSchema>;

export const ThemeComponentsSchema = z.object({
  buttonShape: z.enum(["sharp", "rounded", "pill"]).default("rounded"),
  buttonSize: z.enum(["sm", "md", "lg"]).default("md"),
  projectCardStyle: z
    .enum(["elevated", "bordered", "overlay", "minimal"])
    .default("elevated"),
  imageShape: z.enum(["square", "rounded", "circle"]).default("circle"),
  socialStyle: z.enum(["pills", "icons", "minimal"]).default("pills"),
});

export type ThemeComponents = z.infer<typeof ThemeComponentsSchema>;

export const ThemeAnimationsSchema = z.object({
  enabled: z.boolean().default(true),
  heroEntrance: z
    .enum(["none", "fade", "slide-up", "zoom"])
    .default("slide-up"),
  sectionReveal: z
    .enum(["none", "fade-up", "slide-in"])
    .default("fade-up"),
  staggerCards: z.boolean().default(true),
  hoverEffect: z.enum(["none", "lift", "glow", "scale"]).default("lift"),
  floatingHero: z.boolean().default(false),
  smoothScroll: z.boolean().default(true),
  durationMs: z.number().int().min(150).max(1500).default(500),
  delayMs: z.number().int().min(0).max(500).default(80),
  respectReducedMotion: z.boolean().default(true),
});

export type ThemeAnimations = z.infer<typeof ThemeAnimationsSchema>;

const RawThemeConfigSchema = z.object({
  colorMode: z.enum(["light", "dark"]).default("light"),
  accentColor: HexColorSchema.default("#4f46e5"),
  colors: ThemeColorsSchema.default({}),
  background: ThemeBackgroundSchema.default({}),
  typography: ThemeTypographySchema.default({}),
  layout: ThemeLayoutSchema.default({}),
  components: ThemeComponentsSchema.default({}),
  animations: ThemeAnimationsSchema.default({}),
});

function upgradeLegacyThemeInput(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const legacyAccent =
    typeof obj.accentColor === "string" ? obj.accentColor : undefined;

  if (legacyAccent && (!obj.colors || typeof obj.colors !== "object")) {
    return {
      ...obj,
      colors: {
        accent: legacyAccent,
        primary: legacyAccent,
        buttonBg: legacyAccent,
      },
    };
  }

  return obj;
}

export const PortfolioThemeConfigSchema = z.preprocess(
  upgradeLegacyThemeInput,
  RawThemeConfigSchema
);

export type PortfolioThemeConfig = z.infer<typeof PortfolioThemeConfigSchema>;

// --- Templates, Editor Detail & Assets ---

export const PortfolioTemplateDtoSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  version: z.number().int(),
  config: z.record(z.unknown()).nullable(),
});

export type PortfolioTemplateDto = z.infer<typeof PortfolioTemplateDtoSchema>;

export const TemplateListResponseSchema = z.object({
  templates: z.array(PortfolioTemplateDtoSchema),
});

export type TemplateListResponse = z.infer<typeof TemplateListResponseSchema>;

export const PortfolioEditorDetailSchema = z.object({
  id: z.string().uuid(),
  title: z.string().nullable(),
  slug: z.string(),
  status: PortfolioStatusSchema,
  templateKey: z.string().nullable(),
  theme: PortfolioThemeConfigSchema,
  version: z.number().int(),
  sections: z.array(PortfolioSectionDtoSchema),
  updatedAt: z.string().datetime(),
});

export type PortfolioEditorDetail = z.infer<
  typeof PortfolioEditorDetailSchema
>;

export const PortfolioEditorResponseSchema = z.object({
  portfolio: PortfolioEditorDetailSchema,
});

export type PortfolioEditorResponse = z.infer<
  typeof PortfolioEditorResponseSchema
>;

export const PortfolioEditorSaveRequestSchema = z.object({
  expectedVersion: z.number().int().positive(),
  title: PortfolioTitleSchema,
  slug: PortfolioSlugSchema,
  templateKey: z.string().trim().min(1).max(64).nullable(),
  theme: PortfolioThemeConfigSchema,
  sections: z.array(PortfolioSectionDtoSchema).min(1).max(20),
});

export type PortfolioEditorSaveRequest = z.infer<
  typeof PortfolioEditorSaveRequestSchema
>;

export const AssetPurposeSchema = z.enum([
  "AVATAR",
  "PORTFOLIO",
  "RESUME",
  "OTHER",
]);

export type AssetPurpose = z.infer<typeof AssetPurposeSchema>;

export const AssetSummarySchema = z.object({
  id: z.string().uuid(),
  portfolioId: z.string().uuid().nullable(),
  purpose: AssetPurposeSchema,
  originalName: z.string().nullable(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  url: z.string(),
  createdAt: z.string().datetime(),
});

export type AssetSummary = z.infer<typeof AssetSummarySchema>;

export const AssetResponseSchema = z.object({
  asset: AssetSummarySchema,
});

export type AssetResponse = z.infer<typeof AssetResponseSchema>;
