import {
  ApplyGitHubImportRequestSchema,
  GitHubImportPreviewSchema,
  type ApplyGitHubImportRequest,
  type GitHubImportPreview,
  type GitHubImportRequest,
} from "@magicportfolio/contracts";
import { ImportSource, ImportStatus, Prisma } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";

const GITHUB_TIMEOUT_MS = 10_000;

export type GitHubFetcher = (
  username: string,
  maxRepos: number
) => Promise<GitHubImportPreview>;

let testGitHubFetcher: GitHubFetcher | null = null;

export function setTestGitHubFetcher(fetcher: GitHubFetcher | null): void {
  if (env.nodeEnv !== "test") {
    throw new Error("Test GitHub fetcher can only be set in NODE_ENV=test.");
  }
  testGitHubFetcher = fetcher;
}

async function fetchPublicGitHubProfile(
  username: string,
  maxRepos: number
): Promise<GitHubImportPreview> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "MagicPortfolio-Importer/1.0",
  };

  try {
    const encodedUser = encodeURIComponent(username);
    const [userRes, reposRes] = await Promise.all([
      fetch(`https://api.github.com/users/${encodedUser}`, {
        headers,
        signal: controller.signal,
      }),
      fetch(
        `https://api.github.com/users/${encodedUser}/repos?sort=updated&per_page=${maxRepos}`,
        { headers, signal: controller.signal }
      ),
    ]);

    if (userRes.status === 404) {
      throw new AppError(
        404,
        "GITHUB_USER_NOT_FOUND",
        `GitHub user "${username}" was not found.`
      );
    }

    if (!userRes.ok || !reposRes.ok) {
      throw new AppError(
        502,
        "GITHUB_API_ERROR",
        "Unable to fetch public GitHub profile right now."
      );
    }

    const userJson = (await userRes.json()) as {
      login?: string;
      name?: string | null;
      bio?: string | null;
      location?: string | null;
      html_url?: string;
    };
    const reposJson = (await reposRes.json()) as Array<{
      name?: string;
      description?: string | null;
      html_url?: string;
      language?: string | null;
      topics?: string[];
      stargazers_count?: number;
      fork?: boolean;
    }>;

    const repos = (Array.isArray(reposJson) ? reposJson : [])
      .filter((r) => !r.fork && r.name && r.html_url)
      .slice(0, maxRepos)
      .map((r) => ({
        name: r.name!,
        description: (r.description ?? "").slice(0, 3000),
        url: r.html_url!,
        language: r.language ?? "",
        topics: Array.isArray(r.topics) ? r.topics.slice(0, 15) : [],
        stars: typeof r.stargazers_count === "number" ? r.stargazers_count : 0,
      }));

    return GitHubImportPreviewSchema.parse({
      username: userJson.login ?? username,
      fullName: userJson.name ?? "",
      bio: userJson.bio ?? "",
      location: userJson.location ?? "",
      profileUrl:
        userJson.html_url ?? `https://github.com/${encodeURIComponent(username)}`,
      repos,
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      502,
      "GITHUB_API_ERROR",
      "Unable to connect to GitHub API."
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function createGitHubImportJob(
  userId: string,
  input: GitHubImportRequest
): Promise<{ importJobId: string; preview: GitHubImportPreview }> {
  if (input.portfolioId) {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: input.portfolioId, userId },
      select: { id: true },
    });
    if (!portfolio) {
      throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
    }
  }

  const fetcher =
    env.nodeEnv === "test" && testGitHubFetcher
      ? testGitHubFetcher
      : fetchPublicGitHubProfile;
  const preview = await fetcher(input.username, input.maxRepos);

  const job = await prisma.importJob.create({
    data: {
      userId,
      portfolioId: input.portfolioId ?? null,
      source: ImportSource.GITHUB,
      status: ImportStatus.READY_FOR_REVIEW,
      originalName: preview.username,
      parsedData: preview as unknown as Prisma.InputJsonValue,
      completedAt: new Date(),
    },
  });

  return {
    importJobId: job.id,
    preview,
  };
}

export async function applyGitHubImportJob(
  userId: string,
  importId: string,
  rawInput: ApplyGitHubImportRequest
): Promise<{ portfolioId: string; sectionsUpdated: number }> {
  const input = ApplyGitHubImportRequestSchema.parse(rawInput);
  const now = new Date();

  const sectionsUpdated = await prisma.$transaction(async (tx) => {
    const job = await tx.importJob.findFirst({
      where: { id: importId, userId, source: ImportSource.GITHUB },
    });
    if (!job) {
      throw new AppError(404, "IMPORT_NOT_FOUND", "GitHub import job not found.");
    }
    if (job.status === ImportStatus.APPLIED) {
      throw new AppError(
        409,
        "IMPORT_ALREADY_APPLIED",
        "This GitHub import has already been applied."
      );
    }

    const portfolio = await tx.portfolio.findFirst({
      where: { id: input.portfolioId, userId },
      select: { id: true },
    });
    if (!portfolio) {
      throw new AppError(404, "PORTFOLIO_NOT_FOUND", "Portfolio not found.");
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
      },
    });
    if (claimed.count === 0) {
      throw new AppError(
        409,
        "IMPORT_ALREADY_APPLIED",
        "This GitHub import has already been applied."
      );
    }

    let updated = 0;

    // 1. Projects
    if (input.selectedRepos.length > 0) {
      const existingProjects = await tx.portfolioSection.findUnique({
        where: { portfolioId_key: { portfolioId: input.portfolioId, key: "projects" } },
      });
      const mappedRepos = input.selectedRepos.map((repo) => ({
        name: repo.name,
        description: repo.description,
        url: repo.url,
        technologies: Array.from(
          new Set([repo.language, ...repo.topics].filter(Boolean))
        ).slice(0, 15),
        imageAssetId: null,
      }));

      const prevItems =
        !input.replaceExisting &&
        existingProjects?.content &&
        typeof existingProjects.content === "object" &&
        Array.isArray((existingProjects.content as Record<string, unknown>).items)
          ? ((existingProjects.content as Record<string, unknown>).items as Array<
              Record<string, unknown>
            >)
          : [];

      await tx.portfolioSection.upsert({
        where: { portfolioId_key: { portfolioId: input.portfolioId, key: "projects" } },
        create: {
          portfolioId: input.portfolioId,
          key: "projects",
          title: "Projects",
          position: 3,
          visible: true,
          content: { items: mappedRepos },
        },
        update: {
          content: {
            items: [...prevItems, ...mappedRepos].slice(0, 50),
          } as unknown as Prisma.InputJsonValue,
        },
      });
      updated++;
    }

    // 2. Skills from languages
    if (input.importSkillsFromLanguages) {
      const langs = Array.from(
        new Set(input.selectedRepos.map((r) => r.language).filter(Boolean))
      );
      if (langs.length > 0) {
        const existingSkills = await tx.portfolioSection.findUnique({
          where: { portfolioId_key: { portfolioId: input.portfolioId, key: "skills" } },
        });
        const prevSkills =
          !input.replaceExisting &&
          existingSkills?.content &&
          typeof existingSkills.content === "object" &&
          Array.isArray((existingSkills.content as Record<string, unknown>).items)
            ? ((existingSkills.content as Record<string, unknown>).items as string[])
            : [];
        const merged = Array.from(new Set([...prevSkills, ...langs])).slice(0, 100);
        await tx.portfolioSection.upsert({
          where: { portfolioId_key: { portfolioId: input.portfolioId, key: "skills" } },
          create: {
            portfolioId: input.portfolioId,
            key: "skills",
            title: "Skills",
            position: 2,
            visible: true,
            content: { items: merged },
          },
          update: {
            content: { items: merged },
          },
        });
        updated++;
      }
    }

    // 3. Profile info -> hero & links
    if (input.importProfileInfo && input.profile.profileUrl) {
      const existingLinks = await tx.portfolioSection.findUnique({
        where: { portfolioId_key: { portfolioId: input.portfolioId, key: "links" } },
      });
      const prevLinks =
        !input.replaceExisting &&
        existingLinks?.content &&
        typeof existingLinks.content === "object" &&
        Array.isArray((existingLinks.content as Record<string, unknown>).items)
          ? ((existingLinks.content as Record<string, unknown>).items as Array<{
              label: string;
              url: string;
            }>)
          : [];
      const hasGithub = prevLinks.some((l) => l.url === input.profile.profileUrl);
      const nextLinks = hasGithub
        ? prevLinks
        : [...prevLinks, { label: "GitHub", url: input.profile.profileUrl }];

      await tx.portfolioSection.upsert({
        where: { portfolioId_key: { portfolioId: input.portfolioId, key: "links" } },
        create: {
          portfolioId: input.portfolioId,
          key: "links",
          title: "Social Links",
          position: 6,
          visible: true,
          content: { items: nextLinks },
        },
        update: {
          content: { items: nextLinks },
        },
      });
      updated++;
    }

    await tx.portfolio.update({
      where: { id: input.portfolioId },
      data: { version: { increment: 1 } },
    });

    return updated;
  });

  return {
    portfolioId: input.portfolioId,
    sectionsUpdated,
  };
}
