import {
  AboutSectionContentSchema,
  AchievementsSectionContentSchema,
  ContactSectionContentSchema,
  HeroSectionContentSchema,
  normalizeSectionKey,
  PortfolioSectionDtoSchema,
  PortfolioThemeConfigSchema,
  SafeExternalUrlSchema,
  SafeVideoUrlSchema,
  SectionSettingsSchema,
  ServicesSectionContentSchema,
  TestimonialsSectionContentSchema,
} from "@magicportfolio/contracts";
import { describe, expect, it } from "vitest";

describe("Website Builder Contracts & Backward Compatibility (Step A)", () => {
  it("upgrades legacy { accentColor, colorMode } theme objects seamlessly", () => {
    const upgraded = PortfolioThemeConfigSchema.parse({
      accentColor: "#db2777",
      colorMode: "dark",
    });

    expect(upgraded.colorMode).toBe("dark");
    expect(upgraded.accentColor).toBe("#db2777");
    expect(upgraded.colors.accent).toBe("#db2777");
    expect(upgraded.colors.primary).toBe("#db2777");
    expect(upgraded.colors.buttonBg).toBe("#db2777");
    expect(upgraded.background.type).toBe("solid");
    expect(upgraded.typography.fontFamily).toBe("inter");
    expect(upgraded.layout.headerStyle).toBe("sticky");
    expect(upgraded.components.buttonShape).toBe("rounded");
    expect(upgraded.animations.enabled).toBe(true);
    expect(upgraded.animations.respectReducedMotion).toBe(true);

    const emptyDefaults = PortfolioThemeConfigSchema.parse({});
    expect(emptyDefaults.colors.pageBg).toBe("#f8fafc");
  });

  it("rejects invalid hex colors, unsafe URLs, and arbitrary HTML/iframe video strings", () => {
    expect(() =>
      PortfolioThemeConfigSchema.parse({
        colors: { pageBg: "red" },
      })
    ).toThrow();

    expect(() =>
      PortfolioThemeConfigSchema.parse({
        animations: { durationMs: 50 },
      })
    ).toThrow();

    expect(SafeExternalUrlSchema.safeParse("https://example.com").success).toBe(
      true
    );
    expect(SafeExternalUrlSchema.safeParse("javascript:alert(1)").success).toBe(
      false
    );

    expect(
      SafeVideoUrlSchema.safeParse("https://cdn.example.com/bg.mp4").success
    ).toBe(true);
    expect(
      SafeVideoUrlSchema.safeParse("https://www.youtube.com/watch?v=123").success
    ).toBe(true);
    expect(
      SafeVideoUrlSchema.safeParse("http://cdn.example.com/bg.mp4").success
    ).toBe(false);
    expect(
      SafeVideoUrlSchema.safeParse("<iframe src='https://evil.com'></iframe>")
        .success
    ).toBe(false);
  });

  it("normalizes legacy section keys and validates new website sections + settings", () => {
    expect(normalizeSectionKey("personal")).toBe("hero");
    expect(normalizeSectionKey("summary")).toBe("about");
    expect(normalizeSectionKey("projects")).toBe("projects");

    const hero = HeroSectionContentSchema.parse({
      fullName: "Ada Lovelace",
      headline: "Principal Engineer",
      email: "ada@example.com",
    });
    expect(hero.ctaPrimaryLabel).toBe("View Projects");
    expect(hero.ctaPrimaryTarget).toBe("#projects");

    const about = AboutSectionContentSchema.parse({
      text: "Building web platforms.",
      highlights: ["10+ years", "Open source"],
    });
    expect(about.highlights).toHaveLength(2);

    expect(
      ServicesSectionContentSchema.parse({
        items: [{ title: "Web Architecture", description: "Full-stack Vue & Node" }],
      }).items
    ).toHaveLength(1);

    expect(
      AchievementsSectionContentSchema.parse({
        items: [{ title: "OSS Downloads", metric: "50k+" }],
      }).items
    ).toHaveLength(1);

    expect(
      TestimonialsSectionContentSchema.parse({
        items: [{ author: "Jane", role: "CTO", quote: "Delivered ahead of schedule." }],
      }).items
    ).toHaveLength(1);

    expect(
      ContactSectionContentSchema.parse({ email: "hi@example.com" }).heading
    ).toBe("Let's work together");

    const settings = SectionSettingsSchema.parse({
      backgroundType: "gradient",
      gradientFrom: "#4f46e5",
      gradientTo: "#06b6d4",
      padding: "relaxed",
      layoutVariant: "centered",
    });
    expect(settings.backgroundType).toBe("gradient");

    const sectionDto = PortfolioSectionDtoSchema.parse({
      key: "services",
      title: "Services",
      position: 2,
      visible: true,
      content: { items: [] },
      settings,
    });
    expect(sectionDto.settings?.padding).toBe("relaxed");
  });
});
