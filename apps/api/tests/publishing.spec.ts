import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { SESSION_COOKIE_NAME } from "../src/middleware/auth.js";
import { clearTestOutbox, getTestOutbox } from "../src/services/mailer.js";
import { resetTestDatabase } from "./helpers/testDb.js";

const TEST_ORIGIN = "http://localhost:5175";

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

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

describe("Public Portfolio Publishing & Asset Isolation (Phase 7)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("keeps draft portfolios private, serves published portfolios publicly, and isolates unreferenced assets", async () => {
    const api = request(app);
    const owner = await registerVerifiedUser(api, "pub@example.com");
    const other = await registerVerifiedUser(api, "other-pub@example.com");

    const created = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ title: "Public Site", slug: "ada-public" })
      .expect(201);
    const portfolioId = created.body.portfolio.id as string;

    // Upload two assets: one linked to portfolio, one unlinked
    const linkedAsset = await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .field("purpose", "AVATAR")
      .field("portfolioId", portfolioId)
      .attach("file", VALID_PNG_BYTES, {
        filename: "avatar.png",
        contentType: "image/png",
      })
      .expect(201);

    const privateAsset = await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .field("purpose", "OTHER")
      .attach("file", VALID_PNG_BYTES, {
        filename: "secret.png",
        contentType: "image/png",
      })
      .expect(201);

    const detail = await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", owner.sessionCookie)
      .expect(200);
    const sections = detail.body.portfolio.sections;
    sections[0].content.avatarAssetId = linkedAsset.body.asset.id;

    await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({
        expectedVersion: 1,
        title: "Public Site",
        slug: "ada-public",
        templateKey: null,
        theme: detail.body.portfolio.theme,
        sections,
      })
      .expect(200);

    // Draft is private
    await api.get("/api/v1/public/portfolios/ada-public").expect(404);
    await api
      .get(`/p/ada-public/assets/${linkedAsset.body.asset.id}`)
      .expect(404);

    // Other user cannot publish
    await api
      .post(`/api/v1/portfolios/${portfolioId}/publish`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([other.csrfCookie, other.sessionCookie]))
      .set("X-CSRF-Token", other.csrfToken)
      .expect(404);

    // Owner publishes
    const pubRes = await api
      .post(`/api/v1/portfolios/${portfolioId}/publish`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .expect(200);
    expect(pubRes.body.portfolio.status).toBe("PUBLISHED");

    // Public API returns published portfolio & linked asset
    const publicRes = await api
      .get("/api/v1/public/portfolios/ada-public")
      .expect(200);
    expect(publicRes.body.portfolio.slug).toBe("ada-public");

    await api
      .get(`/p/ada-public/assets/${linkedAsset.body.asset.id}`)
      .expect(200);

    // Unlinked private asset is still 404 on public route
    await api
      .get(`/p/ada-public/assets/${privateAsset.body.asset.id}`)
      .expect(404);

    // Unpublish returns it to private draft
    await api
      .post(`/api/v1/portfolios/${portfolioId}/unpublish`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .expect(200);
    await api.get("/api/v1/public/portfolios/ada-public").expect(404);
  });
});
