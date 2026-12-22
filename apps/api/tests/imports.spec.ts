import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { SESSION_COOKIE_NAME } from "../src/middleware/auth.js";
import { clearTestOutbox, getTestOutbox } from "../src/services/mailer.js";
import { parseResumeText } from "../src/services/resumeParser.js";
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

/**
 * Build a minimal valid PDF buffer containing text (or empty stream for scanned-PDF test).
 */
function buildMinimalPdfBuffer(text?: string): Buffer {
  const streamContent = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : " ";
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent)} >>\nstream\n${streamContent}\nendstream\nendobj`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj",
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body));
    body += `${obj}\n`;
  }
  const xrefOffset = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

describe("Resume Import & Parsing (Phase 3)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("parses structured resume text into sections without inventing missing data", () => {
    const parsed = parseResumeText(`
Ada Lovelace
Principal Software Engineer
ada@example.com | https://github.com/ada
Summary
Experienced engineer building reliable web platforms.
Skills
TypeScript, Vue 3, PostgreSQL
Experience
Staff Engineer at Analytical Engines
Designed scalable systems.
Education
University of London
BSc Mathematics
Projects
Engine Simulator
Built a deterministic execution engine.
Certifications
AWS Solutions Architect
    `);

    expect(parsed.fullName).toBe("Ada Lovelace");
    expect(parsed.email).toBe("ada@example.com");
    expect(parsed.skills).toEqual(["TypeScript", "Vue 3", "PostgreSQL"]);
    expect(parsed.experience).toHaveLength(1);
    expect(parsed.education).toHaveLength(1);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.certifications).toHaveLength(1);
    expect(parsed.links[0]).toEqual({
      label: "GitHub",
      url: "https://github.com/ada",
    });

    const emptyParsed = parseResumeText("   ");
    expect(emptyParsed.fullName).toBe("");
    expect(emptyParsed.warnings.length).toBeGreaterThan(0);
  });

  it("rejects invalid extensions, spoofed magic bytes, malformed DOCX, and oversized files", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "upload-val@example.com"
    );

    // Unsupported extension
    await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("hello"), {
        filename: "malware.exe",
        contentType: "application/octet-stream",
      })
      .expect(400);

    // Spoofed PDF magic bytes
    const spoofed = await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("Not actually a PDF"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      })
      .expect(400);
    expect(spoofed.body.error.code).toBe("INVALID_FILE_SIGNATURE");

    // Malformed DOCX (PK header without valid ZIP central directory)
    const badDocx = await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01]), {
        filename: "corrupt.docx",
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      })
      .expect(400);
    expect(badDocx.body.error.code).toBe("MALFORMED_DOCUMENT");

    // Oversized file (> 5 MB)
    const oversized = await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.alloc(5 * 1024 * 1024 + 10, 0x25), {
        filename: "huge.pdf",
        contentType: "application/pdf",
      })
      .expect(400);
    expect(oversized.body.error.code).toBe("FILE_TOO_LARGE");
  });

  it("uploads PDF for review without auto-applying, prevents duplicate apply, and preserves existing sections", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "apply@example.com"
    );

    const portRes = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "My Portfolio", slug: "apply-test" })
      .expect(201);
    const portfolioId = portRes.body.portfolio.id as string;

    // Seed an existing 'summary' section to test replaceExisting=false preservation
    await prisma.portfolioSection.create({
      data: {
        portfolioId,
        key: "summary",
        title: "Summary",
        position: 1,
        content: { text: "Existing custom summary" },
      },
    });

    const pdfBuf = buildMinimalPdfBuffer("Ada Lovelace ada@example.com");
    const uploadRes = await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .field("portfolioId", portfolioId)
      .attach("file", pdfBuf, {
        filename: "resume.pdf",
        contentType: "application/pdf",
      });

    expect(uploadRes.status, JSON.stringify(uploadRes.body)).toBe(201);

    const importJobId = uploadRes.body.importJob.id as string;
    expect(uploadRes.body.importJob.status).toBe("READY_FOR_REVIEW");

    // Verify sections were NOT auto-applied before user approval
    const heroBefore = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "hero" } },
    });
    expect(heroBefore).toBeNull();

    // Apply approved edits with replaceExisting: false
    await api
      .post(`/api/v1/imports/${importJobId}/apply`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        portfolioId,
        replaceExisting: false,
        data: {
          fullName: "Ada Lovelace",
          headline: "Software Engineer",
          email: "ada@example.com",
          phone: "",
          location: "",
          summary: "New parsed summary",
          skills: ["TypeScript"],
          experience: [],
          education: [],
          projects: [],
          certifications: [],
          links: [],
          warnings: [],
        },
      })
      .expect(200);

    // Existing summary was preserved
    const summaryAfter = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "summary" } },
    });
    expect(summaryAfter?.content).toEqual({ text: "Existing custom summary" });

    // Hero section was created
    const heroAfter = await prisma.portfolioSection.findUnique({
      where: { portfolioId_key: { portfolioId, key: "hero" } },
    });
    expect(heroAfter?.content).toMatchObject({ fullName: "Ada Lovelace" });

    // Duplicate application is blocked with 409
    const dupApply = await api
      .post(`/api/v1/imports/${importJobId}/apply`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        portfolioId,
        replaceExisting: true,
        data: {
          fullName: "Ada",
          headline: "",
          email: "",
          phone: "",
          location: "",
          summary: "",
          skills: [],
          experience: [],
          education: [],
          projects: [],
          certifications: [],
          links: [],
          warnings: [],
        },
      })
      .expect(409);
    expect(dupApply.body.error.code).toBe("IMPORT_ALREADY_APPLIED");
  });

  it("supports discard, manual entry, and prevents cross-user IDOR", async () => {
    const api = request(app);
    const userA = await registerVerifiedUser(api, "imp-a@example.com");
    const userB = await registerVerifiedUser(api, "imp-b@example.com");

    const portB = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .send({ title: "User B Portfolio", slug: "user-b-port" })
      .expect(201);
    const portfolioBId = portB.body.portfolio.id as string;

    const scannedPdf = buildMinimalPdfBuffer();
    const uploadRes = await api
      .post("/api/v1/imports/resume")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .attach("file", scannedPdf, {
        filename: "scanned.pdf",
        contentType: "application/pdf",
      });

    expect(uploadRes.status, JSON.stringify(uploadRes.body)).toBe(201);

    const importId = uploadRes.body.importJob.id as string;
    expect(uploadRes.body.importJob.parsedData.warnings.length).toBeGreaterThan(0);

    // User B cannot read or discard User A's import
    await api
      .get(`/api/v1/imports/${importId}`)
      .set("Cookie", userB.sessionCookie)
      .expect(404);

    await api
      .post(`/api/v1/imports/${importId}/discard`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .expect(404);

    // User A discards their own import
    await api
      .post(`/api/v1/imports/${importId}/discard`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .expect(200);

    // User A cannot apply manual entry to User B's portfolio
    await api
      .post("/api/v1/imports/manual")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        portfolioId: portfolioBId,
        replaceExisting: true,
        data: {
          fullName: "Intruder",
          headline: "",
          email: "",
          phone: "",
          location: "",
          summary: "",
          skills: [],
          experience: [],
          education: [],
          projects: [],
          certifications: [],
          links: [],
          warnings: [],
        },
      })
      .expect(404);

    // User B applies manual entry to their own portfolio
    const manualRes = await api
      .post("/api/v1/imports/manual")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userB.csrfCookie, userB.sessionCookie]))
      .set("X-CSRF-Token", userB.csrfToken)
      .send({
        portfolioId: portfolioBId,
        replaceExisting: true,
        data: {
          fullName: "User B",
          headline: "Designer",
          email: "",
          phone: "",
          location: "",
          summary: "Manual summary",
          skills: ["Figma", "CSS"],
          experience: [],
          education: [],
          projects: [],
          certifications: [],
          links: [],
          warnings: [],
        },
      })
      .expect(200);
    expect(manualRes.body.sectionsUpdated).toBe(3);
  });
});
