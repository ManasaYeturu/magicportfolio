import {
  AiSuggestionContentSchema,
  ContentSuggestionDtoSchema,
  type AcceptAiSuggestionRequest,
  type AiSuggestRequest,
  type ContentSuggestionDto,
} from "@magicportfolio/contracts";
import { Prisma, SuggestionStatus, type ContentSuggestion } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { generateAiSuggestion } from "./aiProvider.js";

function toSuggestionDto(row: ContentSuggestion): ContentSuggestionDto {
  const parsedContent = AiSuggestionContentSchema.parse(row.content);
  return ContentSuggestionDtoSchema.parse({
    id: row.id,
    portfolioId: row.portfolioId,
    sectionKey: row.sectionKey,
    status: row.status,
    content: parsedContent,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
  });
}

export async function createAiSuggestionForPortfolio(
  userId: string,
  portfolioId: string,
  input: AiSuggestRequest
): Promise<ContentSuggestionDto> {
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  });

  if (!portfolio) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  const aiResult = await generateAiSuggestion(input);

  const contentPayload = AiSuggestionContentSchema.parse({
    action: input.action,
    sectionKey: input.sectionKey,
    ...(input.targetIndex !== undefined
      ? { targetIndex: input.targetIndex }
      : {}),
    originalText: input.inputText,
    suggestedText: aiResult.suggestedText,
    ...(aiResult.suggestedItems ? { suggestedItems: aiResult.suggestedItems } : {}),
  });

  const created = await prisma.contentSuggestion.create({
    data: {
      userId,
      portfolioId,
      sectionKey: input.sectionKey,
      content: contentPayload as unknown as Prisma.InputJsonValue,
      status: SuggestionStatus.PENDING,
    },
  });

  return toSuggestionDto(created);
}

export async function listPendingAiSuggestions(
  userId: string,
  portfolioId: string
): Promise<ContentSuggestionDto[]> {
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  });

  if (!portfolio) {
    throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
  }

  const rows = await prisma.contentSuggestion.findMany({
    where: {
      userId,
      portfolioId,
      status: SuggestionStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return rows.map(toSuggestionDto);
}

export async function acceptAiSuggestion(
  userId: string,
  portfolioId: string,
  suggestionId: string,
  input: AcceptAiSuggestionRequest
): Promise<{ suggestion: ContentSuggestionDto; portfolioVersion: number }> {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.contentSuggestion.findFirst({
      where: {
        id: suggestionId,
        portfolioId,
        userId,
      },
    });

    if (!existing) {
      throw new AppError(404, "SUGGESTION_NOT_FOUND", "Suggestion not found.");
    }

    if (existing.status !== SuggestionStatus.PENDING) {
      throw new AppError(
        409,
        "SUGGESTION_ALREADY_REVIEWED",
        "This suggestion has already been reviewed."
      );
    }

    const claimed = await tx.contentSuggestion.updateMany({
      where: {
        id: existing.id,
        userId,
        status: SuggestionStatus.PENDING,
      },
      data: {
        status: SuggestionStatus.ACCEPTED,
        reviewedAt: now,
      },
    });

    if (claimed.count === 0) {
      throw new AppError(
        409,
        "SUGGESTION_ALREADY_REVIEWED",
        "This suggestion has already been reviewed."
      );
    }

    const content = AiSuggestionContentSchema.parse(existing.content);
    const approvedText = input.editedText ?? content.suggestedText;
    const approvedItems = input.editedItems ?? content.suggestedItems;

    const section = await tx.portfolioSection.findUnique({
      where: {
        portfolioId_key: {
          portfolioId,
          key: content.sectionKey,
        },
      },
    });

    if (section && section.content && typeof section.content === "object") {
      const secObj = { ...(section.content as Record<string, unknown>) };

      if (content.action === "recommend_skills" && approvedItems) {
        const current = Array.isArray(secObj.items)
          ? secObj.items.filter((x): x is string => typeof x === "string")
          : [];
        secObj.items = Array.from(new Set([...current, ...approvedItems])).slice(
          0,
          100
        );
      } else if (
        (content.action === "improve_project" ||
          content.action === "improve_experience") &&
        content.targetIndex !== undefined &&
        Array.isArray(secObj.items)
      ) {
        const items = [...secObj.items];
        const target = items[content.targetIndex];
        if (target && typeof target === "object") {
          items[content.targetIndex] = {
            ...(target as Record<string, unknown>),
            description: approvedText,
          };
          secObj.items = items;
        }
      } else if (content.sectionKey === "about") {
        secObj.text = approvedText;
      } else if (content.sectionKey === "hero") {
        secObj.tagline = approvedText;
      }

      await tx.portfolioSection.update({
        where: { id: section.id },
        data: { content: secObj as unknown as Prisma.InputJsonValue },
      });
    }

    const updatedPortfolio = await tx.portfolio.update({
      where: { id: portfolioId },
      data: { version: { increment: 1 } },
      select: { version: true },
    });

    const updatedSuggestion = await tx.contentSuggestion.findUniqueOrThrow({
      where: { id: existing.id },
    });

    return {
      suggestion: toSuggestionDto(updatedSuggestion),
      portfolioVersion: updatedPortfolio.version,
    };
  });
}

export async function rejectAiSuggestion(
  userId: string,
  portfolioId: string,
  suggestionId: string
): Promise<ContentSuggestionDto> {
  const existing = await prisma.contentSuggestion.findFirst({
    where: {
      id: suggestionId,
      portfolioId,
      userId,
    },
  });

  if (!existing) {
    throw new AppError(404, "SUGGESTION_NOT_FOUND", "Suggestion not found.");
  }

  if (existing.status !== SuggestionStatus.PENDING) {
    throw new AppError(
      409,
      "SUGGESTION_ALREADY_REVIEWED",
      "This suggestion has already been reviewed."
    );
  }

  const updated = await prisma.contentSuggestion.update({
    where: { id: existing.id },
    data: {
      status: SuggestionStatus.REJECTED,
      reviewedAt: new Date(),
    },
  });

  return toSuggestionDto(updated);
}
