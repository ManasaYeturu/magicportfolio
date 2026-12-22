import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { csrfProtection } from "../src/middleware/csrf.js";

describe("API security foundation", () => {
  const app = createApiApp();

  beforeEach(() => {
    process.env.NODE_ENV = "test";
  });

  it("exposes a minimal health response", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("issues a CSRF token in a protected cookie", async () => {
    const response = await request(app)
      .get("/api/v1/security/csrf")
      .expect(200);
    expect(response.body.csrfToken).toEqual(expect.any(String));
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(response.headers["cache-control"]).toContain("no-store");
  });

  it("rejects state-changing requests without a matching CSRF token", async () => {
    const testApp = express();
    testApp.use(cookieParser());
    testApp.use(csrfProtection);
    testApp.post("/api/v1/write", (_req, res) => res.sendStatus(204));

    await request(testApp)
      .post("/api/v1/write")
      .set("Origin", "http://localhost:5175")
      .expect(403);
  });

  it("accepts a signed double-submit token from the configured origin", async () => {
    const testApp = express();
    testApp.use(cookieParser());
    testApp.use(csrfProtection);
    testApp.post("/api/v1/write", (_req, res) => res.sendStatus(204));

    const tokenResponse = await request(app).get("/api/v1/security/csrf");
    const setCookie = tokenResponse.headers["set-cookie"];
    const cookieHeader = (Array.isArray(setCookie) ? setCookie[0] : setCookie)
      .split(";")[0];

    await request(testApp)
      .post("/api/v1/write")
      .set("Origin", "http://localhost:5175")
      .set("Cookie", cookieHeader)
      .set("X-CSRF-Token", tokenResponse.body.csrfToken)
      .expect(204);
  });
});
