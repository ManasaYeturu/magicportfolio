import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { SESSION_COOKIE_NAME } from "../src/middleware/auth.js";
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

async function registerUser(
  api: ReturnType<typeof request>,
  email: string,
  verify = true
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

  if (verify) {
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
  }

  return { csrfToken, csrfCookie, sessionCookie };
}

describe("Portfolio CRUD & Security (Step 2B)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("blocks unauthenticated and unverified users from portfolio APIs", async () => {
    const api = request(app);

    await api.get("/api/v1/portfolios").expect(401);

    const { csrfToken, csrfCookie, sessionCookie } = await registerUser(
      api,
      "unverified@example.com",
      false
    );

    const listRes = await api
      .get("/api/v1/portfolios")
      .set("Cookie", sessionCookie)
      .expect(403);
    expect(listRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    const createRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Blocked Portfolio" })
      .expect(403);
    expect(createRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("creates, lists, updates, and deletes portfolios with stats", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerUser(
      api,
      "owner@example.com",
      true
    );

    const createRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Frontend Engineer", slug: "frontend-eng" })
      .expect(201);

    const portfolioId = createRes.body.portfolio.id as string;
    expect(createRes.body.portfolio).toMatchObject({
      title: "Frontend Engineer",
      slug: "frontend-eng",
      status: "DRAFT",
    });

    const listRes = await api
      .get("/api/v1/portfolios")
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(listRes.body.portfolios).toHaveLength(1);
    expect(listRes.body.stats).toEqual({
      total: 1,
      drafts: 1,
      published: 0,
    });

    const patchRes = await api
      .patch(`/api/v1/portfolios/${portfolioId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Senior Frontend Engineer", slug: "senior-fe" })
      .expect(200);
    expect(patchRes.body.portfolio.title).toBe("Senior Frontend Engineer");
    expect(patchRes.body.portfolio.slug).toBe("senior-fe");

    await api
      .delete(`/api/v1/portfolios/${portfolioId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .expect(200);

    const afterDelete = await api
      .get("/api/v1/portfolios")
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(afterDelete.body.portfolios).toHaveLength(0);
  });

  it("enforces slug uniqueness with 409 and validates template keys", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerUser(
      api,
      "slugs@example.com",
      true
    );

    await prisma.portfolioTemplate.create({
      data: {
        key: "modern-dev",
        name: "Modern Developer",
        active: true,
      },
    });

    await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        title: "First",
        slug: "unique-slug",
        templateKey: "modern-dev",
      })
      .expect(201);

    const dupSlugRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Second", slug: "unique-slug" })
      .expect(409);
    expect(dupSlugRes.body.error.code).toBe("SLUG_ALREADY_IN_USE");

    const badTemplateRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        title: "Bad Template",
        templateKey: "nonexistent-template",
      })
      .expect(400);
    expect(badTemplateRes.body.error.code).toBe("INVALID_TEMPLATE");
  });

  it("prevents cross-user IDOR on portfolio read, update, and delete", async () => {
    const api = request(app);
    const userA = await registerUser(api, "a-port@example.com", true);
    const userB = await registerUser(api, "b-port@example.com", true);

    const created = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ title: "Private Portfolio", slug: "user-a-private" })
      .expect(201);
    const portfolioId = created.body.portfolio.id as string;

    const listB = await api
      .get("/api/v1/portfolios")
      .set("Cookie", userB.sessionCookie)
      .expect(200);
    expect(listB.body.portfolios).toHaveLength(0);

    await api
      .patch(`/api/v1/portfolios/${portfolioId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .send({ title: "Hijacked" })
      .expect(404);

    await api
      .delete(`/api/v1/portfolios/${portfolioId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .expect(404);
  });
});
