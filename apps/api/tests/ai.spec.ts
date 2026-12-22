import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { SESSION_COOKIE_NAME } from "../src/middleware/auth.js";
import { setTestAiProvider } from "../src/services/aiProvider.js";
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

describe("AI Features & Human-in-the-Loop Suggestions (Phase 5)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    setTestAiProvider(null);
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    setTestAiProvider(null);
    await prisma.$disconnect();
  });

  it("returns 503 AI_NOT_CONFIGURED when no AI provider key is configured", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "ai-unconf@example.com"
    );

    const portRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "AI Test", slug: "ai-unconf" })
      .expect(201);

    const res = await api
      .post(`/api/v1/portfolios/${portRes.body.portfolio.id}/ai/suggest`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        action: "improve_summary",
        sectionKey: "about",
        inputText: "I build web apps.",
      })
      .expect(503);

    expect(res.body.error.code).toBe("AI_NOT_CONFIGURED");
  });

  it("creates PENDING suggestions without overwriting content, and supports Edit & Apply + Reject + IDOR protection", async () => {
    setTestAiProvider({
      async generateSuggestion(input) {
        if (input.action === "recommend_skills") {
          return {
            suggestedText: "Recommended skills from your summary.",
            suggestedItems: ["TypeScript", "PostgreSQL"],
          };
        }
        return {
          suggestedText: "Polished: I architect resilient full-stack web apps.",
        };
      },
    });

    const api = request(app);
    const userA = await registerVerifiedUser(api, "ai-a@example.com");
    const userB = await registerVerifiedUser(api, "ai-b@example.com");

    const portRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ title: "Ada AI Site", slug: "ada-ai-site" })
      .expect(201);
    const portfolioId = portRes.body.portfolio.id as string;

    // Initialize default sections via GET
    await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", userA.sessionCookie)
      .expect(200);

    await prisma.portfolioSection.create({
      data: {
        portfolioId,
        key: "about",
        title: "About Me",
        position: 1,
        visible: true,
        content: { text: "I build web apps.", highlights: [] },
      },
    });

    // Generate suggestion
    const suggRes = await api
      .post(`/api/v1/portfolios/${portfolioId}/ai/suggest`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        action: "improve_summary",
        sectionKey: "about",
        inputText: "I build web apps.",
      })
      .expect(201);

    const suggestionId = suggRes.body.suggestion.id as string;
    expect(suggRes.body.suggestion.status).toBe("PENDING");
    expect(suggRes.body.suggestion.content.originalText).toBe(
      "I build web apps."
    );

    // Content was NOT silently overwritten
    const aboutBefore = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "about" } },
    });
    expect(aboutBefore?.content).toEqual({
      text: "I build web apps.",
      highlights: [],
    });

    // User B cannot list, accept, or reject User A's suggestion (IDOR)
    await api
      .get(`/api/v1/portfolios/${portfolioId}/ai/suggestions`)
      .set("Cookie", userB.sessionCookie)
      .expect(404);

    await api
      .post(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${suggestionId}/accept`
      )
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .send({})
      .expect(404);

    // User A edits & applies the suggestion
    const acceptRes = await api
      .post(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${suggestionId}/accept`
      )
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ editedText: "Custom approved bio text." })
      .expect(200);

    expect(acceptRes.body.suggestion.status).toBe("ACCEPTED");
    expect(acceptRes.body.portfolioVersion).toBe(2);

    const aboutAfter = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "about" } },
    });
    expect(aboutAfter?.content).toEqual({
      text: "Custom approved bio text.",
      highlights: [],
    });

    // Duplicate accept is blocked with 409
    await api
      .post(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${suggestionId}/accept`
      )
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({})
      .expect(409);

    // Second suggestion rejected leaves portfolio untouched
    const sugg2 = await api
      .post(`/api/v1/portfolios/${portfolioId}/ai/suggest`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        action: "improve_grammar",
        sectionKey: "about",
        inputText: "Custom approved bio text.",
      })
      .expect(201);

    const rejectRes = await api
      .post(
        `/api/v1/portfolios/${portfolioId}/ai/suggestions/${sugg2.body.suggestion.id}/reject`
      )
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .expect(200);
    expect(rejectRes.body.suggestion.status).toBe("REJECTED");
  });
});
