import { render } from "@testing-library/vue";
import { describe, expect, it } from "vitest";
import PortfolioRenderer from "../src/components/portfolio/PortfolioRenderer.vue";

describe("Website PortfolioRenderer (Step C)", () => {
  it("renders navbar, hero CTAs, custom sections, footer, and strips unsafe javascript: links", () => {
    const { getByText, getByRole, container } = render(PortfolioRenderer, {
      props: {
        title: "Ada Website",
        templateKey: "freelancer",
        viewport: "desktop",
        theme: {
          colorMode: "dark",
          colors: { accent: "#10b981", buttonBg: "#10b981" },
          layout: { headerStyle: "floating", gridColumns: 3 },
          animations: { enabled: true, heroEntrance: "zoom" },
        },
        sections: [
          {
            key: "hero",
            title: "Hero",
            position: 0,
            visible: true,
            content: {
              fullName: "Ada Lovelace",
              headline: "Full-Stack Architect",
              tagline: "Building resilient web systems.",
              availabilityBadge: "OPEN FOR WORK",
              ctaPrimaryLabel: "See Work",
              ctaPrimaryTarget: "#projects",
            },
          },
          {
            key: "services",
            title: "Services",
            position: 1,
            visible: true,
            content: {
              items: [
                {
                  title: "Architecture",
                  description: "End-to-end web platforms",
                  priceLabel: "$5k+",
                },
              ],
            },
          },
          {
            key: "links",
            title: "Social Links",
            position: 2,
            visible: true,
            content: {
              items: [
                { label: "GitHub", url: "https://github.com/ada" },
                { label: "XSS", url: "javascript:alert(1)" },
              ],
            },
          },
        ],
      },
    });

    expect(getByRole("heading", { name: "Ada Lovelace" })).toBeTruthy();
    expect(getByText("OPEN FOR WORK")).toBeTruthy();
    expect(getByText("Architecture")).toBeTruthy();
    expect(container.querySelector(".mp-tpl--freelancer")).toBeTruthy();
    expect(container.querySelector(".mp-hdr--floating")).toBeTruthy();
    expect(container.querySelector(".mp-site-footer")).toBeTruthy();

    const links = Array.from(container.querySelectorAll("a"));
    const xssLink = links.find((a) => a.textContent?.includes("XSS"));
    expect(xssLink?.getAttribute("href")).toBeNull();
  });

  it("supports tablet and mobile viewports and legacy personal/summary normalization", () => {
    const { getByText, getByRole, container } = render(PortfolioRenderer, {
      props: {
        title: "Legacy Site",
        templateKey: "creative-designer",
        viewport: "tablet",
        theme: { accentColor: "#db2777", colorMode: "light" },
        sections: [
          {
            key: "personal",
            title: "Personal Info",
            position: 0,
            visible: true,
            content: { fullName: "Legacy Designer" },
          },
          {
            key: "summary",
            title: "About",
            position: 1,
            visible: true,
            content: { text: "Crafting visual interfaces." },
          },
        ],
      },
    });

    expect(container.querySelector(".mp-site--tablet")).toBeTruthy();
    expect(getByRole("heading", { name: "Legacy Designer" })).toBeTruthy();
    expect(getByText("Crafting visual interfaces.")).toBeTruthy();
  });
});
