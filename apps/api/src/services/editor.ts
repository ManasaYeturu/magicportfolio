import {
  AboutSectionContentSchema,
  AchievementsSectionContentSchema,
  CertificationsSectionContentSchema,
  ContactSectionContentSchema,
  EducationSectionContentSchema,
  ExperienceSectionContentSchema,
  HeroSectionContentSchema,
  LinksSectionContentSchema,
  normalizeSectionKey,
  PortfolioEditorDetailSchema,
  PortfolioThemeConfigSchema,
  ProjectsSectionContentSchema,
  SectionKeySchema,
  SectionSettingsSchema,
  ServicesSectionContentSchema,
  SkillsSectionContentSchema,
  TestimonialsSectionContentSchema,
  type PortfolioEditorDetail,
  type PortfolioEditorSaveRequest,
  type PortfolioSectionDto,
  type WebsiteSectionKey,
} from "@magicportfolio/contracts";
import { Prisma, type Portfolio, type PortfolioSection } from "@prisma/client";
import type { ZodTypeAny } from "zod";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { ensureDefaultTemplates } from "./templates.js";

const DEFAULT_WEBSITE_SECTIONS: WebsiteSectionKey[] = [
  "hero",
  "about",
  "skills",
  "projects",
  "experience",
  "contact",
  "links",
];

const SECTION_TITLES: Record<WebsiteSectionKey, string> = {
  hero: "Hero",
  about: "About Me",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  projects: "Projects",
  services: "Services",
  achievements: "Achievements",
  certifications: "Certifications",
  testimonials: "Testimonials",
  contact: "Contact",
  links: "Social Links",
};

const SECTION_SCHEMAS: Record<WebsiteSectionKey, ZodTypeAny> = {
  hero: HeroSectionContentSchema,
  about: AboutSectionContentSchema,
  skills: SkillsSectionContentSchema,
  experience: ExperienceSectionContentSchema,
  education: EducationSectionContentSchema,
  projects: ProjectsSectionContentSchema,
  services: ServicesSectionContentSchema,
  achievements: AchievementsSectionContentSchema,
  certifications: CertificationsSectionContentSchema,
  testimonials: TestimonialsSectionContentSchema,
  contact: ContactSectionContentSchema,
  links: LinksSectionContentSchema,
};

function validateSectionContent(
  key: WebsiteSectionKey,
  content: Record<string, unknown>
): Prisma.InputJsonValue {
  const schema = SECTION_SCHEMAS[key];
  const parsed = schema.safeParse(content);
  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_SECTION_CONTENT",
      `Invalid content in section "${key}".`,
      { fieldErrors: parsed.error.flatten().fieldErrors }
    );
  }
  return parsed.data as Prisma.InputJsonValue;
}

function normalizeStoredSectionContent(
  key: WebsiteSectionKey,
  rawContent: unknown
): Record<string, unknown> {
  const obj =
    rawContent && typeof rawContent === "object" && !Array.isArray(rawContent)
      ? (rawContent as Record<string, unknown>)
      : {};
  const parsed = SECTION_SCHEMAS[key].safeParse(obj);
  return parsed.success ? (parsed.data as Record<string, unknown>) : obj;
}

export function toEditorDetail(
  portfolio: Portfolio,
  sections: PortfolioSection[]
): PortfolioEditorDetail {
  const normalizedSections: PortfolioSectionDto[] = [];
  const seenKeys = new Set<WebsiteSectionKey>();

  for (const s of sections) {
    const keyParsed = SectionKeySchema.safeParse(s.key);
    if (!keyParsed.success) continue;
    const normalizedKey = normalizeSectionKey(keyParsed.data);
    if (seenKeys.has(normalizedKey)) continue;
    seenKeys.add(normalizedKey);

    const parsedSettings = SectionSettingsSchema.safeParse(s.settings ?? {});
    normalizedSections.push({
      key: normalizedKey,
      title: s.title ?? SECTION_TITLES[normalizedKey],
      position: normalizedSections.length,
      visible: s.visible,
      content: normalizeStoredSectionContent(normalizedKey, s.content),
      settings: parsedSettings.success
        ? parsedSettings.data
        : SectionSettingsSchema.parse({}),
    });
  }

  // Only initialize default website sections when the portfolio has zero saved sections
  if (normalizedSections.length === 0) {
    for (const key of DEFAULT_WEBSITE_SECTIONS) {
      normalizedSections.push({
        key,
        title: SECTION_TITLES[key],
        position: normalizedSections.length,
        visible: true,
        content: SECTION_SCHEMAS[key].parse({}) as Record<string, unknown>,
        settings: SectionSettingsSchema.parse({}),
      });
    }
  }

  const parsedTheme = PortfolioThemeConfigSchema.safeParse(
    portfolio.theme ?? {}
  );

  return PortfolioEditorDetailSchema.parse({
    id: portfolio.id,
    title: portfolio.title ?? null,
    slug: portfolio.slug,
    status: portfolio.status,
    templateKey: portfolio.templateKey ?? "modern-developer",
    theme: parsedTheme.success
      ? parsedTheme.data
      : PortfolioThemeConfigSchema.parse({}),
    version: portfolio.version,
    sections: normalizedSections,
    updatedAt: portfolio.updatedAt.toISOString(),
  });
}

function isSlugConflictError(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  if (error.code !== "P2002") return false;
  const target = error.meta?.target;
  return Array.isArray(target) ? target.includes("slug") : true;
}

export async function getPortfolioForEditor(
  userId: string,
  portfolioId: string
): Promise<PortfolioEditorDetail> {
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    include: {
      sections: {
        orderBy: { position: "asc" },
      },
    },
  });

  if (!portfolio) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  return toEditorDetail(portfolio, portfolio.sections);
}

export async function savePortfolioEditor(
  userId: string,
  portfolioId: string,
  input: PortfolioEditorSaveRequest
): Promise<PortfolioEditorDetail> {
  if (input.templateKey) {
    let template = await prisma.portfolioTemplate.findFirst({
      where: { key: input.templateKey, active: true },
      select: { key: true },
    });
    if (!template) {
      await ensureDefaultTemplates();
      template = await prisma.portfolioTemplate.findFirst({
        where: { key: input.templateKey, active: true },
        select: { key: true },
      });
    }
    if (!template) {
      throw new AppError(
        400,
        "INVALID_TEMPLATE",
        "Selected portfolio template is not available."
      );
    }
  }

  const seenKeys = new Set<WebsiteSectionKey>();
  const validatedSections = input.sections.map((sec, index) => {
    const normalizedKey = normalizeSectionKey(sec.key);
    if (seenKeys.has(normalizedKey)) {
      throw new AppError(
        400,
        "DUPLICATE_SECTION_KEY",
        `Duplicate section key "${normalizedKey}".`
      );
    }
    seenKeys.add(normalizedKey);
    const settings = SectionSettingsSchema.parse(sec.settings ?? {});
    return {
      key: normalizedKey,
      title: sec.title,
      position: index,
      visible: sec.visible,
      content: validateSectionContent(normalizedKey, sec.content),
      settings: settings as unknown as Prisma.InputJsonValue,
    };
  });

  const activeKeys = validatedSections.map((s) => s.key);

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.portfolio.updateMany({
        where: {
          id: portfolioId,
          userId,
          version: input.expectedVersion,
        },
        data: {
          title: input.title,
          slug: input.slug,
          templateKey: input.templateKey,
          theme: input.theme as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        const exists = await tx.portfolio.findFirst({
          where: { id: portfolioId, userId },
          select: { id: true },
        });
        if (!exists) {
          throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
        }
        throw new AppError(
          409,
          "VERSION_CONFLICT",
          "Portfolio has been updated elsewhere. Please reload the latest version."
        );
      }

      // Remove sections explicitly deleted by the user (and clean legacy keys once normalized)
      await tx.portfolioSection.deleteMany({
        where: {
          portfolioId,
          key: { notIn: activeKeys },
        },
      });

      for (const sec of validatedSections) {
        await tx.portfolioSection.upsert({
          where: {
            portfolioId_key: {
              portfolioId,
              key: sec.key,
            },
          },
          create: {
            portfolioId,
            key: sec.key,
            title: sec.title,
            position: sec.position,
            visible: sec.visible,
            content: sec.content,
            settings: sec.settings,
          },
          update: {
            title: sec.title,
            position: sec.position,
            visible: sec.visible,
            content: sec.content,
            settings: sec.settings,
          },
        });
      }

      const fresh = await tx.portfolio.findFirstOrThrow({
        where: { id: portfolioId, userId },
        include: {
          sections: {
            orderBy: { position: "asc" },
          },
        },
      });

      return toEditorDetail(fresh, fresh.sections);
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isSlugConflictError(error)) {
      throw new AppError(
        409,
        "SLUG_ALREADY_IN_USE",
        "This portfolio URL slug is already taken."
      );
    }
    throw error;
  }
}
