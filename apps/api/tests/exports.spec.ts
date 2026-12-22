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

describe("Portfolio Exports — HTML, ZIP & PDF (Phase 8)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("generates HTML, ZIP, and PDF exports, enforces owner-only downloads, and rejects expired links", async () => {
    const api = request(app);
    const owner = await registerVerifiedUser(api, "exp-owner@example.com");
    const other = await registerVerifiedUser(api, "exp-other@example.com");

    const portRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ title: "Exportable Site", slug: "export-site" })
      .expect(201);
    const portfolioId = portRes.body.portfolio.id as string;

    // HTML export
    const htmlJob = await api
      .post(`/api/v1/portfolios/${portfolioId}/exports`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ format: "HTML" })
      .expect(201);
    expect(htmlJob.body.exportJob.status).toBe("READY");

    const htmlDownload = await api
      .get(htmlJob.body.exportJob.downloadUrl)
      .set("Cookie", owner.sessionCookie)
      .expect(200);
    expect(htmlDownload.text).toContain("<!doctype html>");

    // ZIP export
    const zipJob = await api
      .post(`/api/v1/portfolios/${portfolioId}/exports`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ format: "ZIP" })
      .expect(201);
    await api
      .get(zipJob.body.exportJob.downloadUrl)
      .set("Cookie", owner.sessionCookie)
      .expect(200);

    // PDF export
    const pdfJob = await api
      .post(`/api/v1/portfolios/${portfolioId}/exports`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([owner.csrfCookie, owner.sessionCookie]))
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ format: "PDF" })
      .expect(201);
    await api
      .get(pdfJob.body.exportJob.downloadUrl)
      .set("Cookie", owner.sessionCookie)
      .expect(200);

    // Cross-user IDOR blocked
    await api
      .get(htmlJob.body.exportJob.downloadUrl)
      .set("Cookie", other.sessionCookie)
      .expect(404);

    // Expired export returns 410 EXPORT_EXPIRED
    await prisma.exportJob.update({
      where: { id: htmlJob.body.exportJob.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredRes = await api
      .get(htmlJob.body.exportJob.downloadUrl)
      .set("Cookie", owner.sessionCookie)
      .expect(410);
    expect(expiredRes.body.error.code).toBe("EXPORT_EXPIRED");
  });
});
