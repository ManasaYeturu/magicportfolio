import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";

describe("foundation API", () => {
  it("returns health data using the shared response contract", async () => {
    const response = await request(createApiApp())
      .get("/api/v1/health")
      .expect(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("does not allow an unconfigured origin", async () => {
    const response = await request(createApiApp())
      .get("/api/v1/health")
      .set("Origin", "https://untrusted.example")
      .expect(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
