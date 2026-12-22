import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { SESSION_COOKIE_NAME } from "../src/middleware/auth.js";
import { setTestGitHubFetcher } from "../src/services/githubImport.js";
import { clearTestOutbox, getTestOutbox } from "../src/services/mailer.js";
import { resetTestDatabase } from "./helpers/testDb.js";

const TEST_ORIGIN = "http://localhost:5175";

function extractCookies(setCookieHeader: string | string[] | undefined): string[] {
  if (!setCookieHeader) return [];
  return Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
}

function getCookieValue(
  setCookieHeader: string | string[] | undefined,
  name: string
): string | undefined {
  const match = extractCookies(setCookieHeader).find((c) =>
    c.startsWith(`${name}=`)
  );
  return match ? match.split(";")[0].slice(name.length + 1) : undefined;
}

function buildCookieHeader(cookies: Array<string | undefined>): string {
  return cookies.filter((c): c is string => Boolean(c)).join("; ");
}

async function getCsrfContext(api: ReturnType<typeof request>) {
  const res = await api.get("/api/v1/security/csrf").expect(200);
  const csrfToken = res.body.csrfToken as string;
  const csrfCookie = extractCookies(res.headers["set-cookie"])
    .find((c) => c.startsWith("mp_csrf="))
    ?.split(";")[0];
  return { csrfToken, csrfCookie };
}

async function registerVerifiedUser(
  api: ReturnType<typeof request>,
  email: string
) {
  const { csrfToken, csrfCookie } = await getCsrfContext(api);
  const regRes = await api
    .post("/api/v1/auth/register")
    .set("Origin", TEST_ORIGIN)
    .set("Cookie", buildCookieHeader([csrfCookie]))
    .set("X-CSRF-Token", csrfToken)
    .send({ email, password: "StrongPassword123!" })
    .expect(201);

  const sessionCookie = `${SESSION_COOKIE_NAME}=${getCookieValue(
    regRes.headers["set-cookie"],
    SESSION_COOKIE_NAME
  )}`;

  const verificationEmail = [...getTestOutbox()]
    .reverse()
    .find((m) => m.to === email && m.kind === "verification");
  await api
    .post("/api/v1/auth/verify-email")
    .set("Origin", TEST_ORIGIN)
    .set("Cookie", buildCookieHeader([csrfCookie]))
    .set("X-CSRF-Token", csrfToken)
    .send({ token: verificationEmail!.token })
    .expect(200);

  return { csrfToken, csrfCookie, sessionCookie };
}

describe("GitHub Profile Import (Phase 6)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    setTestGitHubFetcher(null);
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    setTestGitHubFetcher(null);
    await prisma.$disconnect();
  });

  it("rejects invalid GitHub usernames, stages preview without auto-apply, and applies selected repos", async () => {
    setTestGitHubFetcher(async (username) => ({
      username,
      fullName: "Ada Lovelace",
      bio: "Analytical computing pioneer.",
      location: "London",
      profileUrl: `https://github.com/${username}`,
      repos: [
        {
          name: "analytical-engine",
          description: "Symbolic computation engine",
          url: `https://github.com/${username}/analytical-engine`,
          language: "TypeScript",
          topics: ["math", "compiler"],
          stars: 42,
        },
      ],
    }));

    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "gh@example.com"
    );

    const portRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "GH Portfolio", slug: "gh-port" })
      .expect(201);
    const portfolioId = portRes.body.portfolio.id as string;

    // Invalid username rejected
    await api
      .post("/api/v1/imports/github")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ username: "bad/user?ssrf=1" })
      .expect(400);

    // Fetch preview
    const previewRes = await api
      .post("/api/v1/imports/github")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ username: "ada", portfolioId })
      .expect(201);

    expect(previewRes.body.preview.repos).toHaveLength(1);

    // Not auto-applied yet
    const projBefore = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "projects" } },
    });
    expect(projBefore).toBeNull();

    // Apply selected repos
    const applyRes = await api
      .post(`/api/v1/imports/github/${previewRes.body.importJobId}/apply`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        portfolioId,
        replaceExisting: false,
        importProfileInfo: true,
        importSkillsFromLanguages: true,
        profile: {
          fullName: "Ada Lovelace",
          bio: "Analytical computing pioneer.",
          location: "London",
          profileUrl: "https://github.com/ada",
        },
        selectedRepos: previewRes.body.preview.repos,
      })
      .expect(200);

    expect(applyRes.body.sectionsUpdated).toBe(3);

    // Duplicate apply blocked with 409
    await api
      .post(`/api/v1/imports/github/${previewRes.body.importJobId}/apply`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        portfolioId,
        replaceExisting: false,
        importProfileInfo: true,
        importSkillsFromLanguages: true,
        profile: {
          fullName: "Ada Lovelace",
          bio: "",
          location: "",
          profileUrl: "https://github.com/ada",
        },
        selectedRepos: [],
      })
      .expect(409);
  });
});
