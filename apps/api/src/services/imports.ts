import { randomUUID } from "node:crypto";
import {
  ParsedResumeDataSchema,
  type ApplyImportRequest,
  type ImportJobSummary,
  type ManualPortfolioProfileRequest,
  type ParsedResumeData,
} from "@magicportfolio/contracts";
import { ImportStatus, Prisma, type ImportJob } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import type { ValidatedResumeFile } from "./fileValidation.js";
import { extractAndParseResume } from "./resumeParser.js";
import { storage } from "./storage.js";

function toImportJobSummary(job: ImportJob): ImportJobSummary {
  const parsed =
    job.parsedData !== null
      ? ParsedResumeDataSchema.safeParse(job.parsedData)
      : null;

  return {
    id: job.id,
    portfolioId: job.portfolioId ?? null,
    source: job.source,
    status: job.status,
    originalName: job.originalName ?? null,
    mimeType: job.mimeType ?? null,
    sizeBytes: job.sizeBytes ?? null,
    parsedData: parsed && parsed.success ? parsed.data : null,
    errorCode: job.errorCode ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

interface SectionSpec {
  key: string;
  title: string;
  position: number;
  content: Prisma.InputJsonValue;
  hasContent: boolean;
}

function buildSectionSpecs(data: ParsedResumeData): SectionSpec[] {
  const hasPersonal = Boolean(
    data.fullName || data.headline || data.email || data.phone || data.location
  );
  return [
    {
      key: "hero",
      title: "Hero",
      position: 0,
      hasContent: hasPersonal,
      content: {
        fullName: data.fullName,
        headline: data.headline,
        tagline: "",
        ctaPrimaryLabel: "View Projects",
        ctaPrimaryTarget: "#projects",
        ctaSecondaryLabel: "Contact Me",
        ctaSecondaryTarget: "#contact",
        availabilityBadge: "",
        email: data.email,
        phone: data.phone,
        location: data.location,
        avatarAssetId: null,
      },
    },
    {
      key: "about",
      title: "About Me",
      position: 1,
      hasContent: Boolean(data.summary),
      content: { text: data.summary, highlights: [] },
    },
    {
      key: "skills",
      title: "Skills",
      position: 2,
      hasContent: data.skills.length > 0,
      content: { items: data.skills },
    },
    {
      key: "experience",
      title: "Experience",
      position: 3,
      hasContent: data.experience.length > 0,
      content: { items: data.experience },
    },
    {
      key: "education",
      title: "Education",
      position: 4,
      hasContent: data.education.length > 0,
      content: { items: data.education },
    },
    {
      key: "projects",
      title: "Projects",
      position: 5,
      hasContent: data.projects.length > 0,
      content: { items: data.projects },
    },
    {
      key: "certifications",
      title: "Certifications",
      position: 6,
      hasContent: data.certifications.length > 0,
      content: { items: data.certifications },
    },
    {
      key: "links",
      title: "Links",
      position: 7,
      hasContent: data.links.length > 0,
      content: { items: data.links },
    },
  ];
}

async function applySectionsInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  portfolioId: string,
  data: ParsedResumeData,
  replaceExisting: boolean
): Promise<number> {
  const portfolio = await tx.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  });

  if (!portfolio) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  const existingSections = await tx.portfolioSection.findMany({
    where: { portfolioId },
    select: { key: true },
  });
  const existingKeys = new Set(existingSections.map((s) => s.key));

  const specs = buildSectionSpecs(data);
  let updatedCount = 0;

  for (const spec of specs) {
    if (!spec.hasContent) continue;

    const hasLegacyMatch =
      (spec.key === "hero" && existingKeys.has("personal")) ||
      (spec.key === "about" && existingKeys.has("summary"));

    if ((existingKeys.has(spec.key) || hasLegacyMatch) && !replaceExisting) {
      // Preserve existing portfolio content unless the user explicitly chooses to replace it
      continue;
    }

    await tx.portfolioSection.upsert({
      where: {
        portfolioId_key: {
          portfolioId,
          key: spec.key,
        },
      },
      create: {
        portfolioId,
        key: spec.key,
        title: spec.title,
        position: spec.position,
        content: spec.content,
        visible: true,
      },
      update: {
        title: spec.title,
        content: spec.content,
      },
    });
    updatedCount++;
  }

  return updatedCount;
}

export async function createResumeImportJob(
  userId: string,
  file: ValidatedResumeFile,
  portfolioId?: string
): Promise<ImportJobSummary> {
  if (portfolioId) {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: portfolioId, userId },
      select: { id: true },
    });
    if (!portfolio) {
      throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
    }
  }

  const storageKey = `users/${userId}/imports/${randomUUID()}.${file.extension}`;
  await storage.putObject(storageKey, file.buffer);

  const job = await prisma.importJob.create({
    data: {
      userId,
      portfolioId: portfolioId ?? null,
      source: file.source,
      status: ImportStatus.PROCESSING,
      originalName: file.safeOriginalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      storageKey,
    },
  });

  try {
    const parsedData = await extractAndParseResume(file.source, file.buffer);
    const updated = await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: ImportStatus.READY_FOR_REVIEW,
        parsedData: parsedData as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });
    return toImportJobSummary(updated);
  } catch (error) {
    const errorCode =
      error instanceof AppError ? error.code : "DOCUMENT_PARSE_FAILED";
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: ImportStatus.FAILED,
        errorCode,
        storageKey: null,
        completedAt: new Date(),
      },
    });
    await storage.deleteObject(storageKey).catch(() => {});
    throw error;
  }
}

export async function getUserImportJob(
  userId: string,
  importId: string
): Promise<ImportJobSummary> {
  const job = await prisma.importJob.findFirst({
    where: { id: importId, userId },
  });

  if (!job) {
    throw new AppError(404, "IMPORT_NOT_FOUND", "Import job not found.");
  }

  return toImportJobSummary(job);
}

export async function applyImportJobToPortfolio(
  userId: string,
  importId: string,
  input: ApplyImportRequest
): Promise<{ portfolioId: string; sectionsUpdated: number; importJobId: string }> {
  const now = new Date();

  const sectionsUpdated = await prisma.$transaction(async (tx) => {
    const job = await tx.importJob.findFirst({
      where: { id: importId, userId },
    });

    if (!job) {
      throw new AppError(404, "IMPORT_NOT_FOUND", "Import job not found.");
    }

    if (job.status === ImportStatus.APPLIED) {
      throw new AppError(
        409,
        "IMPORT_ALREADY_APPLIED",
        "This import has already been applied."
      );
    }

    if (job.status !== ImportStatus.READY_FOR_REVIEW) {
      throw new AppError(
        400,
        "IMPORT_NOT_REVIEWABLE",
        "This import is not ready for review."
      );
    }

    const claimed = await tx.importJob.updateMany({
      where: {
        id: job.id,
        userId,
        status: ImportStatus.READY_FOR_REVIEW,
      },
      data: {
        status: ImportStatus.APPLIED,
        portfolioId: input.portfolioId,
        authorizedAt: now,
        parsedData: input.data as unknown as Prisma.InputJsonValue,
      },
    });

    if (claimed.count === 0) {
      throw new AppError(
        409,
        "IMPORT_ALREADY_APPLIED",
        "This import has already been applied."
      );
    }

    return applySectionsInTransaction(
      tx,
      userId,
      input.portfolioId,
      input.data,
      input.replaceExisting
    );
  });

  return {
    portfolioId: input.portfolioId,
    sectionsUpdated,
    importJobId: importId,
  };
}

export async function discardImportJob(
  userId: string,
  importId: string
): Promise<void> {
  const job = await prisma.importJob.findFirst({
    where: { id: importId, userId },
  });

  if (!job) {
    throw new AppError(404, "IMPORT_NOT_FOUND", "Import job not found.");
  }

  if (job.status === ImportStatus.APPLIED) {
    throw new AppError(
      400,
      "CANNOT_DISCARD_APPLIED_IMPORT",
      "Cannot discard an import that has already been applied."
    );
  }

  if (job.storageKey) {
    await storage.deleteObject(job.storageKey).catch(() => {});
  }

  await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: ImportStatus.DISCARDED,
      storageKey: null,
      parsedData: Prisma.JsonNull,
    },
  });
}

export async function applyManualPortfolioProfile(
  userId: string,
  input: ManualPortfolioProfileRequest
): Promise<{ portfolioId: string; sectionsUpdated: number }> {
  const sectionsUpdated = await prisma.$transaction(async (tx) =>
    applySectionsInTransaction(
      tx,
      userId,
      input.portfolioId,
      input.data,
      input.replaceExisting
    )
  );

  return {
    portfolioId: input.portfolioId,
    sectionsUpdated,
  };
}
