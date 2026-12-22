import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import {
  requireAuth,
  requireVerifiedEmail,
  SESSION_COOKIE_NAME,
} from "../src/middleware/auth.js";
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
  const cookies = extractCookies(setCookieHeader);
  const match = cookies.find((c) => c.startsWith(`${name}=`));
  if (!match) return undefined;
  return match.split(";")[0].slice(name.length + 1);
}

function buildCookieHeader(cookies: Array<string | undefined>): string {
  return cookies.filter((c): c is string => Boolean(c)).join("; ");
}

async function getCsrfContext(agent: ReturnType<typeof request>) {
  const res = await agent.get("/api/v1/security/csrf").expect(200);
  const csrfToken = res.body.csrfToken as string;
  const csrfCookieRaw = extractCookies(res.headers["set-cookie"]).find((c) =>
    c.startsWith("mp_csrf=")
  );
  const csrfCookie = csrfCookieRaw?.split(";")[0];
  return { csrfToken, csrfCookie };
}

describe("Authentication & Session Foundation (Step 2A)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("rejects state-changing auth requests without a valid CSRF token", async () => {
    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .send({
        email: "nocsrf@example.com",
        password: "StrongPassword123!",
      })
      .expect(403);
  });

  it("registers a user, hashes password with Argon2id, stores hashed session token, and sends verification email", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    const res = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        email: "Alice@Example.com ",
        password: "StrongPassword123!",
        fullName: "Alice Example",
      })
      .expect(201);

    expect(res.body.user).toMatchObject({
      email: "alice@example.com",
      fullName: "Alice Example",
      emailVerified: false,
    });

    const sessionToken = getCookieValue(
      res.headers["set-cookie"],
      SESSION_COOKIE_NAME
    );
    expect(sessionToken).toBeTruthy();

    const dbUser = await prisma.user.findUnique({
      where: { email: "alice@example.com" },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash).toMatch(/^\$argon2id\$/);

    const dbSession = await prisma.session.findFirst({
      where: { userId: dbUser!.id },
    });
    expect(dbSession).not.toBeNull();
    expect(dbSession!.tokenHash).not.toBe(sessionToken);

    const outbox = getTestOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].kind).toBe("verification");
    expect(outbox[0].to).toBe("alice@example.com");
  });

  it("blocks duplicate email registration with 409", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "dup@example.com", password: "StrongPassword123!" })
      .expect(201);

    const dupRes = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "dup@example.com", password: "StrongPassword123!" })
      .expect(409);

    expect(dupRes.body.error.code).toBe("EMAIL_ALREADY_IN_USE");
  });

  it("enforces email verification on protected routes and allows verification + resend", async () => {
    const protectedApp = express();
    protectedApp.use(cookieParser());
    protectedApp.get(
      "/api/v1/protected-test",
      requireAuth,
      requireVerifiedEmail,
      (_req, res) => res.json({ ok: true })
    );

    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    const regRes = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "verify@example.com", password: "StrongPassword123!" })
      .expect(201);

    const sessionCookie = `${SESSION_COOKIE_NAME}=${getCookieValue(
      regRes.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    // Unverified user is blocked from protected dashboard/portfolio APIs
    const blockedRes = await request(protectedApp)
      .get("/api/v1/protected-test")
      .set("Cookie", sessionCookie)
      .expect(403);
    expect(blockedRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    // Resend verification issues a new token and invalidates the old one
    const firstToken = getTestOutbox()[0].token;
    await api
      .post("/api/v1/auth/resend-verification")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .expect(200);

    const secondToken = getTestOutbox()[1].token;
    expect(secondToken).not.toBe(firstToken);

    await api
      .post("/api/v1/auth/verify-email")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ token: firstToken })
      .expect(400);

    const verifyRes = await api
      .post("/api/v1/auth/verify-email")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ token: secondToken })
      .expect(200);
    expect(verifyRes.body.user.emailVerified).toBe(true);

    await request(protectedApp)
      .get("/api/v1/protected-test")
      .set("Cookie", sessionCookie)
      .expect(200);
  });

  it("supports login, /me, logout, and clears session cookie", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "login@example.com", password: "StrongPassword123!" })
      .expect(201);

    await api
      .post("/api/v1/auth/login")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "login@example.com", password: "WrongPassword!" })
      .expect(401);

    const loginRes = await api
      .post("/api/v1/auth/login")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "login@example.com", password: "StrongPassword123!" })
      .expect(200);

    const sessionCookie = `${SESSION_COOKIE_NAME}=${getCookieValue(
      loginRes.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    const meRes = await api
      .get("/api/v1/auth/me")
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(meRes.body.user.email).toBe("login@example.com");

    const logoutRes = await api
      .post("/api/v1/auth/logout")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .expect(200);

    const clearedCookieHeader = extractCookies(
      logoutRes.headers["set-cookie"]
    ).find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(clearedCookieHeader).toContain(`${SESSION_COOKIE_NAME}=;`);

    await api
      .get("/api/v1/auth/me")
      .set("Cookie", sessionCookie)
      .expect(401);
  });

  it("lists and revokes sessions while preventing cross-user IDOR", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    // User A registers and creates a second session
    const regA = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "usera@example.com", password: "StrongPassword123!" })
      .expect(201);
    const sessionA1 = `${SESSION_COOKIE_NAME}=${getCookieValue(
      regA.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    const loginA2 = await api
      .post("/api/v1/auth/login")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "usera@example.com", password: "StrongPassword123!" })
      .expect(200);
    const sessionA2 = `${SESSION_COOKIE_NAME}=${getCookieValue(
      loginA2.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    // User B registers
    const regB = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "userb@example.com", password: "StrongPassword123!" })
      .expect(201);
    const sessionB = `${SESSION_COOKIE_NAME}=${getCookieValue(
      regB.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    const listA = await api
      .get("/api/v1/auth/sessions")
      .set("Cookie", sessionA1)
      .expect(200);
    expect(listA.body.sessions).toHaveLength(2);
    const otherSession = listA.body.sessions.find(
      (s: { isCurrent: boolean }) => !s.isCurrent
    );

    // User B cannot revoke User A's session
    await api
      .delete(`/api/v1/auth/sessions/${otherSession.id}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionB]))
      .set("X-CSRF-Token", csrfToken)
      .expect(404);

    // User A revokes their other session
    await api
      .delete(`/api/v1/auth/sessions/${otherSession.id}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionA1]))
      .set("X-CSRF-Token", csrfToken)
      .expect(200);

    await api.get("/api/v1/auth/me").set("Cookie", sessionA2).expect(401);
    await api.get("/api/v1/auth/me").set("Cookie", sessionA1).expect(200);
  });

  it("handles forgot-password without enumeration and revokes all sessions on reset", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    const regRes = await api
      .post("/api/v1/auth/register")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "reset@example.com", password: "OldPassword123!" })
      .expect(201);
    const sessionCookie = `${SESSION_COOKIE_NAME}=${getCookieValue(
      regRes.headers["set-cookie"],
      SESSION_COOKIE_NAME
    )}`;

    // Non-existent email returns same generic 200
    const unknownRes = await api
      .post("/api/v1/auth/forgot-password")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "nobody@example.com" })
      .expect(200);

    const knownRes = await api
      .post("/api/v1/auth/forgot-password")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "reset@example.com" })
      .expect(200);

    expect(unknownRes.body.message).toBe(knownRes.body.message);

    const resetEmail = getTestOutbox().find((m) => m.kind === "password_reset");
    expect(resetEmail).toBeTruthy();

    await api
      .post("/api/v1/auth/reset-password")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ token: resetEmail!.token, password: "NewStrongPassword123!" })
      .expect(200);

    // Token is single-use
    await api
      .post("/api/v1/auth/reset-password")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ token: resetEmail!.token, password: "AnotherPassword123!" })
      .expect(400);

    // Old session was revoked
    await api
      .get("/api/v1/auth/me")
      .set("Cookie", sessionCookie)
      .expect(401);

    // Can log in with new password
    await api
      .post("/api/v1/auth/login")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "reset@example.com", password: "NewStrongPassword123!" })
      .expect(200);
  });

  it("enforces rate limiting on auth endpoints when enabled", async () => {
    process.env.ENABLE_RATE_LIMIT_IN_TEST = "true";
    const limitedApp = createApiApp();
    const api = request(limitedApp);
    const { csrfToken, csrfCookie } = await getCsrfContext(api);

    for (let i = 0; i < 10; i++) {
      await api
        .post("/api/v1/auth/login")
        .set("Origin", TEST_ORIGIN)
        .set("Cookie", buildCookieHeader([csrfCookie]))
        .set("X-CSRF-Token", csrfToken)
        .send({ email: "rate@example.com", password: "WrongPassword123!" })
        .expect(401);
    }

    const throttled = await api
      .post("/api/v1/auth/login")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ email: "rate@example.com", password: "WrongPassword123!" })
      .expect(429);

    expect(throttled.body.error.code).toBe("RATE_LIMITED");
  });
});
