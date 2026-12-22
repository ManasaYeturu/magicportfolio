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

describe("Templates, Portfolio Editor & Assets (Phase 4)", () => {
  const app = createApiApp();

  beforeEach(async () => {
    clearTestOutbox();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("seeds and lists six distinct active templates idempotently", async () => {
    const api = request(app);
    const { sessionCookie } = await registerVerifiedUser(
      api,
      "tpl@example.com"
    );

    const first = await api
      .get("/api/v1/templates")
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(first.body.templates).toHaveLength(6);
    expect(first.body.templates[0].config.theme).toBeTruthy();
    expect(first.body.templates[0].config.defaultSections).toBeTruthy();

    const second = await api
      .get("/api/v1/templates")
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(second.body.templates).toHaveLength(6);
  });

  it("saves editor changes transactionally, enforces optimistic concurrency, and rejects unsafe URLs", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "editor@example.com"
    );

    await api
      .get("/api/v1/templates")
      .set("Cookie", sessionCookie)
      .expect(200);

    const created = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "My Site", slug: "editor-site" })
      .expect(201);
    const portfolioId = created.body.portfolio.id as string;

    const detailRes = await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", sessionCookie)
      .expect(200);
    expect(detailRes.body.portfolio.version).toBe(1);
    expect(detailRes.body.portfolio.sections).toHaveLength(7);

    const sections = detailRes.body.portfolio.sections;
    // Toggle visibility of 'contact' and move 'projects' earlier
    const reordered = [...sections];
    const projIdx = reordered.findIndex((s: { key: string }) => s.key === "projects");
    const [proj] = reordered.splice(projIdx, 1);
    reordered.splice(2, 0, proj);
    const contact = reordered.find((s: { key: string }) => s.key === "contact");
    contact.visible = false;

    const hero = reordered.find((s: { key: string }) => s.key === "hero");
    hero.content.fullName = "Ada Lovelace";

    const saveRes = await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        expectedVersion: 1,
        title: "Ada Portfolio",
        slug: "editor-site",
        templateKey: "creative-designer",
        theme: { accentColor: "#db2777", colorMode: "dark" },
        sections: reordered.map((s, idx) => ({ ...s, position: idx })),
      })
      .expect(200);

    expect(saveRes.body.portfolio.version).toBe(2);
    expect(saveRes.body.portfolio.templateKey).toBe("creative-designer");
    expect(saveRes.body.portfolio.sections[2].key).toBe("projects");

    // Stale expectedVersion: 1 is rejected with 409 VERSION_CONFLICT
    const conflictRes = await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        expectedVersion: 1,
        title: "Stale Overwrite",
        slug: "editor-site",
        templateKey: "modern-developer",
        theme: { accentColor: "#4f46e5", colorMode: "light" },
        sections: reordered,
      })
      .expect(409);
    expect(conflictRes.body.error.code).toBe("VERSION_CONFLICT");

    // Reject javascript: URL in links section
    const xssSections = saveRes.body.portfolio.sections.map(
      (s: { key: string; content: Record<string, unknown> }) =>
        s.key === "links"
          ? {
              ...s,
              content: {
                items: [{ label: "Bad", url: "javascript:alert(1)" }],
              },
            }
          : s
    );

    const xssRes = await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        expectedVersion: 2,
        title: "Ada Portfolio",
        slug: "editor-site",
        templateKey: "creative-designer",
        theme: { accentColor: "#db2777", colorMode: "dark" },
        sections: xssSections,
      })
      .expect(400);
    expect(xssRes.body.error.code).toBe("INVALID_SECTION_CONTENT");
  });

  it("validates image uploads, blocks SVG/spoofed files, enforces ownership, and blocks deleting referenced assets", async () => {
    const api = request(app);
    const userA = await registerVerifiedUser(api, "asset-a@example.com");
    const userB = await registerVerifiedUser(api, "asset-b@example.com");

    const portA = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ title: "Asset Site", slug: "asset-site" })
      .expect(201);
    const portfolioId = portA.body.portfolio.id as string;

    // Reject SVG
    await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .attach("file", Buffer.from("<svg></svg>"), {
        filename: "icon.svg",
        contentType: "image/svg+xml",
      })
      .expect(400);

    // Reject spoofed PNG
    await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .attach("file", Buffer.from("not a png"), {
        filename: "fake.png",
        contentType: "image/png",
      })
      .expect(400);

    // Reject > 2 MB
    await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .attach("file", Buffer.alloc(2 * 1024 * 1024 + 10, 0), {
        filename: "huge.png",
        contentType: "image/png",
      })
      .expect(400);

    // Valid PNG upload
    const uploadRes = await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .field("purpose", "AVATAR")
      .field("portfolioId", portfolioId)
      .attach("file", VALID_PNG_BYTES, {
        filename: "avatar.png",
        contentType: "image/png",
      })
      .expect(201);
    const assetId = uploadRes.body.asset.id as string;

    // Owner can read; User B cannot (IDOR)
    await api
      .get(`/api/v1/assets/${assetId}`)
      .set("Cookie", userA.sessionCookie)
      .expect(200);
    await api
      .get(`/api/v1/assets/${assetId}`)
      .set("Cookie", userB.sessionCookie)
      .expect(404);

    // Reference asset in portfolio personal section
    const detail = await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", userA.sessionCookie)
      .expect(200);
    const sections = detail.body.portfolio.sections;
    sections[0].content.avatarAssetId = assetId;

    await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        expectedVersion: 1,
        title: "Asset Site",
        slug: "asset-site",
        templateKey: null,
        theme: { accentColor: "#4f46e5", colorMode: "light" },
        sections,
      })
      .expect(200);

    // Deleting referenced asset is blocked with 409 ASSET_IN_USE
    const inUseRes = await api
      .delete(`/api/v1/assets/${assetId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .expect(409);
    expect(inUseRes.body.error.code).toBe("ASSET_IN_USE");

    // Unlink asset, save, then delete succeeds
    sections[0].content.avatarAssetId = null;
    await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        expectedVersion: 2,
        title: "Asset Site",
        slug: "asset-site",
        templateKey: null,
        theme: { accentColor: "#4f46e5", colorMode: "light" },
        sections,
      })
      .expect(200);

    await api
      .delete(`/api/v1/assets/${assetId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([userA.csrfCookie, userA.sessionCookie]))
      .set("X-CSRF-Token", userA.csrfToken)
      .expect(200);
  });

  it("persists full theme, animations, section settings, and adding/removing sections", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "builder-full@example.com"
    );

    const created = await api
      .post("/api/v1/portfolios")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Visual Website", slug: "visual-site" })
      .expect(201);
    const portfolioId = created.body.portfolio.id as string;

    const detail = await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", sessionCookie)
      .expect(200);

    // Remove 'experience', add 'services' and 'testimonials' with custom section settings
    const nextSections = detail.body.portfolio.sections
      .filter((s: { key: string }) => s.key !== "experience")
      .concat([
        {
          key: "services",
          title: "Services",
          position: 99,
          visible: true,
          content: {
            items: [
              {
                title: "UI Engineering",
                description: "Design systems & Vue apps",
                priceLabel: "$3,000+",
              },
            ],
          },
          settings: {
            backgroundType: "gradient",
            backgroundColor: "#ffffff",
            gradientFrom: "#4f46e5",
            gradientTo: "#06b6d4",
            padding: "relaxed",
            layoutVariant: "grid",
          },
        },
        {
          key: "testimonials",
          title: "Testimonials",
          position: 100,
          visible: true,
          content: {
            items: [
              {
                author: "Grace Hopper",
                role: "VP Engineering",
                quote: "Exceptional craft and reliability.",
              },
            ],
          },
        },
      ]);

    const fullTheme = {
      colorMode: "dark",
      accentColor: "#10b981",
      colors: {
        pageBg: "#090d16",
        surfaceBg: "#111827",
        primary: "#10b981",
        secondary: "#3b82f6",
        accent: "#10b981",
        headingText: "#f8fafc",
        bodyText: "#cbd5e1",
        buttonBg: "#10b981",
        buttonText: "#052e16",
        border: "#1f2937",
      },
      background: {
        type: "gradient",
        solidColor: "#090d16",
        gradientAngle: 160,
        gradientStops: [
          { color: "#090d16", position: 0 },
          { color: "#064e3b", position: 100 },
        ],
        animatedGradient: true,
        imageAssetId: null,
        imageUrl: "",
        imagePosition: "center",
        imageSize: "cover",
        overlayColor: "#000000",
        overlayOpacity: 0.4,
        videoUrl: "https://cdn.example.com/intro.mp4",
      },
      typography: {
        fontFamily: "space-grotesk",
        headingSize: "xl",
        bodySize: "lg",
        headingWeight: 800,
        lineHeight: 1.8,
        textAlign: "center",
      },
      layout: {
        contentWidth: "wide",
        sectionSpacing: "relaxed",
        containerPadding: "lg",
        gridColumns: 3,
        cardRadius: "lg",
        cardShadow: "lg",
        cardBorder: false,
        headerStyle: "floating",
      },
      components: {
        buttonShape: "pill",
        buttonSize: "lg",
        projectCardStyle: "overlay",
        imageShape: "rounded",
        socialStyle: "icons",
      },
      animations: {
        enabled: true,
        heroEntrance: "zoom",
        sectionReveal: "slide-in",
        staggerCards: true,
        hoverEffect: "glow",
        floatingHero: true,
        smoothScroll: true,
        durationMs: 650,
        delayMs: 120,
        respectReducedMotion: true,
      },
    };

    await api
      .put(`/api/v1/portfolios/${portfolioId}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        expectedVersion: 1,
        title: "Visual Website",
        slug: "visual-site",
        templateKey: "software-engineer",
        theme: fullTheme,
        sections: nextSections.map((s: Record<string, unknown>, idx: number) => ({
          ...s,
          position: idx,
        })),
      })
      .expect(200);

    const reloaded = await api
      .get(`/api/v1/portfolios/${portfolioId}`)
      .set("Cookie", sessionCookie)
      .expect(200);

    expect(reloaded.body.portfolio.theme.typography.fontFamily).toBe(
      "space-grotesk"
    );
    expect(reloaded.body.portfolio.theme.animations.heroEntrance).toBe("zoom");
    expect(reloaded.body.portfolio.theme.background.videoUrl).toBe(
      "https://cdn.example.com/intro.mp4"
    );

    const keys = reloaded.body.portfolio.sections.map(
      (s: { key: string }) => s.key
    );
    expect(keys).not.toContain("experience");
    expect(keys).toContain("services");
    expect(keys).toContain("testimonials");

    const servicesSec = reloaded.body.portfolio.sections.find(
      (s: { key: string }) => s.key === "services"
    );
    expect(servicesSec.settings.backgroundType).toBe("gradient");
    expect(servicesSec.settings.padding).toBe("relaxed");
  });

  it("normalizes legacy theme and personal/summary sections without losing content and protects theme background assets", async () => {
    const api = request(app);
    const { csrfToken, csrfCookie, sessionCookie } = await registerVerifiedUser(
      api,
      "legacy-compat@example.com"
    );

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: "legacy-compat@example.com" },
    });

    const legacyPortfolio = await prisma.portfolio.create({
      data: {
        userId: user.id,
        title: "Legacy Site",
        slug: "legacy-site",
        theme: { accentColor: "#db2777", colorMode: "dark" },
        sections: {
          create: [
            {
              key: "personal",
              title: "Personal Info",
              position: 0,
              visible: true,
              content: {
                fullName: "Legacy Dev",
                headline: "Architect",
                email: "legacy@example.com",
              },
            },
            {
              key: "summary",
              title: "Summary",
              position: 1,
              visible: true,
              content: { text: "Preserved bio text." },
            },
          ],
        },
      },
    });

    const detail = await api
      .get(`/api/v1/portfolios/${legacyPortfolio.id}`)
      .set("Cookie", sessionCookie)
      .expect(200);

    expect(detail.body.portfolio.theme.colors.accent).toBe("#db2777");
    expect(detail.body.portfolio.sections[0].key).toBe("hero");
    expect(detail.body.portfolio.sections[0].content.fullName).toBe(
      "Legacy Dev"
    );
    expect(detail.body.portfolio.sections[1].key).toBe("about");
    expect(detail.body.portfolio.sections[1].content.text).toBe(
      "Preserved bio text."
    );

    // Upload background image and reference it in theme.background.imageAssetId
    const uploadRes = await api
      .post("/api/v1/assets")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .field("purpose", "PORTFOLIO")
      .attach("file", VALID_PNG_BYTES, {
        filename: "hero-bg.png",
        contentType: "image/png",
      })
      .expect(201);
    const bgAssetId = uploadRes.body.asset.id as string;

    const updatedTheme = {
      ...detail.body.portfolio.theme,
      background: {
        ...detail.body.portfolio.theme.background,
        type: "image",
        imageAssetId: bgAssetId,
      },
    };

    await api
      .put(`/api/v1/portfolios/${legacyPortfolio.id}/editor`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .send({
        expectedVersion: 1,
        title: "Legacy Site",
        slug: "legacy-site",
        templateKey: null,
        theme: updatedTheme,
        sections: detail.body.portfolio.sections,
      })
      .expect(200);

    const blockedDelete = await api
      .delete(`/api/v1/assets/${bgAssetId}`)
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", buildCookieHeader([csrfCookie, sessionCookie]))
      .set("X-CSRF-Token", csrfToken)
      .expect(409);
    expect(blockedDelete.body.error.code).toBe("ASSET_IN_USE");
  });
});
