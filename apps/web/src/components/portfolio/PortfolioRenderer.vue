<script setup lang="ts">
import {
  normalizeSectionKey,
  PortfolioThemeConfigSchema,
  type PortfolioSectionDto,
  type PortfolioThemeConfig,
  type SectionSettings,
} from "@magicportfolio/contracts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";

const props = withDefaults(
  defineProps<{
    title: string | null;
    templateKey: string | null;
    theme: Partial<PortfolioThemeConfig> | Record<string, unknown>;
    sections: PortfolioSectionDto[];
    viewport?: "desktop" | "tablet" | "mobile";
    assetBaseUrl?: string;
    replayKey?: number;
    fullPage?: boolean;
  }>(),
  {
    viewport: "desktop",
    assetBaseUrl: "/api/v1/assets",
    replayKey: 0,
    fullPage: false,
  }
);

const rootEl = ref<HTMLElement | null>(null);
const mobileMenuOpen = ref(false);
const revealedKeys = ref<Set<string>>(new Set());

const resolvedTheme = computed<PortfolioThemeConfig>(() =>
  PortfolioThemeConfigSchema.parse(props.theme ?? {})
);

const activeTemplate = computed(() => props.templateKey || "modern-developer");

const normalizedSections = computed(() =>
  [...props.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      ...s,
      normalizedKey: normalizeSectionKey(s.key),
    }))
);

const heroSection = computed(() =>
  normalizedSections.value.find((s) => s.normalizedKey === "hero")
);

const bodySections = computed(() =>
  normalizedSections.value.filter((s) => s.normalizedKey !== "hero")
);

const navSections = computed(() =>
  bodySections.value.filter((s) => s.normalizedKey !== "links").slice(0, 6)
);

const linksSection = computed(() =>
  bodySections.value.find((s) => s.normalizedKey === "links")
);

function str(val: unknown): string {
  return typeof val === "string" ? val : "";
}

function strArray(val: unknown): string[] {
  return Array.isArray(val)
    ? val.filter((item): item is string => typeof item === "string")
    : [];
}

function objArray(val: unknown): Array<Record<string, unknown>> {
  return Array.isArray(val)
    ? val.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      )
    : [];
}

function safeExternalHref(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  if (trimmed.startsWith("#")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function safeDirectVideoSrc(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return undefined;
    const p = parsed.pathname.toLowerCase();
    return p.endsWith(".mp4") || p.endsWith(".webm") ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function assetSrc(assetId: unknown): string | undefined {
  if (typeof assetId !== "string" || !assetId.trim()) return undefined;
  return `${props.assetBaseUrl}/${encodeURIComponent(assetId.trim())}`;
}

const FONT_STACKS: Record<PortfolioThemeConfig["typography"]["fontFamily"], string> = {
  inter: "Inter, ui-sans-serif, system-ui, -apple-system, sans-serif",
  "plus-jakarta": "'Plus Jakarta Sans', Inter, ui-sans-serif, system-ui, sans-serif",
  "space-grotesk": "'Space Grotesk', Inter, ui-sans-serif, system-ui, sans-serif",
  playfair: "'Playfair Display', Georgia, 'Times New Roman', serif",
  "jetbrains-mono": "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  poppins: "Poppins, Inter, ui-sans-serif, system-ui, sans-serif",
};

const HEADING_SIZES: Record<PortfolioThemeConfig["typography"]["headingSize"], string> = {
  sm: "1.75rem",
  md: "2.25rem",
  lg: "2.75rem",
  xl: "3.25rem",
};

const BODY_SIZES: Record<PortfolioThemeConfig["typography"]["bodySize"], string> = {
  sm: "0.9rem",
  md: "1rem",
  lg: "1.125rem",
};

const CONTENT_WIDTHS: Record<PortfolioThemeConfig["layout"]["contentWidth"], string> = {
  narrow: "46rem",
  medium: "56rem",
  wide: "68rem",
  full: "84rem",
};

const SECTION_SPACINGS: Record<PortfolioThemeConfig["layout"]["sectionSpacing"], string> = {
  compact: "2.25rem",
  normal: "3.5rem",
  relaxed: "5rem",
};

const CONTAINER_PADDINGS: Record<PortfolioThemeConfig["layout"]["containerPadding"], string> = {
  sm: "1rem",
  md: "1.5rem",
  lg: "2.25rem",
};

const CARD_RADII: Record<PortfolioThemeConfig["layout"]["cardRadius"], string> = {
  none: "0px",
  sm: "0.375rem",
  md: "0.75rem",
  lg: "1.125rem",
  full: "1.5rem",
};

const CARD_SHADOWS: Record<PortfolioThemeConfig["layout"]["cardShadow"], string> = {
  none: "none",
  sm: "0 1px 3px rgba(0,0,0,0.08)",
  md: "0 10px 24px rgba(0,0,0,0.12)",
  lg: "0 20px 40px rgba(0,0,0,0.18)",
};

const BTN_RADII: Record<PortfolioThemeConfig["components"]["buttonShape"], string> = {
  sharp: "0.25rem",
  rounded: "0.5rem",
  pill: "999px",
};

const backgroundLayerStyle = computed(() => {
  const bg = resolvedTheme.value.background;
  if (bg.type === "gradient") {
    const stops = bg.gradientStops
      .map((s) => `${s.color} ${s.position}%`)
      .join(", ");
    return {
      backgroundColor: bg.solidColor,
      backgroundImage: `linear-gradient(${bg.gradientAngle}deg, ${stops})`,
      backgroundSize: bg.animatedGradient ? "200% 200%" : "100% 100%",
    };
  }
  if (bg.type === "image") {
    const imgUrl = bg.imageAssetId
      ? assetSrc(bg.imageAssetId)
      : safeExternalHref(bg.imageUrl);
    return {
      backgroundColor: bg.solidColor,
      backgroundImage: imgUrl ? `url("${imgUrl}")` : undefined,
      backgroundPosition: bg.imagePosition,
      backgroundSize: bg.imageSize,
      backgroundRepeat: "no-repeat",
    };
  }
  return {
    backgroundColor: bg.solidColor || resolvedTheme.value.colors.pageBg,
  };
});

const rootCssVars = computed(() => {
  const t = resolvedTheme.value;
  return {
    "--pv-page-bg": t.colors.pageBg,
    "--pv-surface-bg": t.colors.surfaceBg,
    "--pv-primary": t.colors.primary,
    "--pv-secondary": t.colors.secondary,
    "--pv-accent": t.colors.accent,
    "--pv-heading-text": t.colors.headingText,
    "--pv-body-text": t.colors.bodyText,
    "--pv-button-bg": t.colors.buttonBg,
    "--pv-button-text": t.colors.buttonText,
    "--pv-border": t.colors.border,
    "--pv-font": FONT_STACKS[t.typography.fontFamily],
    "--pv-h-size": HEADING_SIZES[t.typography.headingSize],
    "--pv-b-size": BODY_SIZES[t.typography.bodySize],
    "--pv-h-weight": String(t.typography.headingWeight),
    "--pv-line-height": String(t.typography.lineHeight),
    "--pv-align": t.typography.textAlign,
    "--pv-width": CONTENT_WIDTHS[t.layout.contentWidth],
    "--pv-spacing": SECTION_SPACINGS[t.layout.sectionSpacing],
    "--pv-pad": CONTAINER_PADDINGS[t.layout.containerPadding],
    "--pv-cols": String(t.layout.gridColumns),
    "--pv-card-radius": CARD_RADII[t.layout.cardRadius],
    "--pv-card-shadow": CARD_SHADOWS[t.layout.cardShadow],
    "--pv-card-border-width": t.layout.cardBorder ? "1px" : "0px",
    "--pv-btn-radius": BTN_RADII[t.components.buttonShape],
    "--pv-anim-dur": `${t.animations.durationMs}ms`,
    "--pv-anim-delay": `${t.animations.delayMs}ms`,
  };
});

function sectionStyle(settings?: SectionSettings) {
  if (!settings) return {};
  const style: Record<string, string> = {};
  if (settings.backgroundType === "solid") {
    style.backgroundColor = settings.backgroundColor;
  } else if (settings.backgroundType === "gradient") {
    style.backgroundImage = `linear-gradient(135deg, ${settings.gradientFrom}, ${settings.gradientTo})`;
  }
  return style;
}

function scrollToSection(target: string): void {
  mobileMenuOpen.value = false;
  if (!target.startsWith("#") || !rootEl.value) return;
  const el = rootEl.value.querySelector(target);
  if (el && typeof el.scrollIntoView === "function") {
    el.scrollIntoView({
      behavior: resolvedTheme.value.animations.smoothScroll
        ? "smooth"
        : "auto",
    });
  }
}

let observer: IntersectionObserver | null = null;

function setupRevealObserver(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }

  const anim = resolvedTheme.value.animations;
  if (
    !anim.enabled ||
    anim.sectionReveal === "none" ||
    typeof window === "undefined" ||
    typeof IntersectionObserver === "undefined"
  ) {
    revealedKeys.value = new Set(
      bodySections.value.map((s) => s.normalizedKey)
    );
    return;
  }

  revealedKeys.value = new Set();
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const key = entry.target.getAttribute("data-section-key");
          if (key) {
            revealedKeys.value = new Set([...revealedKeys.value, key]);
          }
        }
      }
    },
    { threshold: 0.08 }
  );

  if (rootEl.value) {
    const targets = rootEl.value.querySelectorAll("[data-section-key]");
    targets.forEach((el) => observer?.observe(el));
  }
}

onMounted(() => {
  setupRevealObserver();
});

onBeforeUnmount(() => {
  observer?.disconnect();
});

watch(
  () => [props.replayKey, resolvedTheme.value.animations.sectionReveal, bodySections.value.length],
  () => {
    setupRevealObserver();
  }
);
</script>

<template>
  <div
    ref="rootEl"
    :key="replayKey"
    :class="[
      'mp-site',
      `mp-tpl--${activeTemplate}`,
      `mp-mode--${resolvedTheme.colorMode}`,
      `mp-hdr--${resolvedTheme.layout.headerStyle}`,
      `mp-btn-sz--${resolvedTheme.components.buttonSize}`,
      `mp-card-st--${resolvedTheme.components.projectCardStyle}`,
      `mp-img-sh--${resolvedTheme.components.imageShape}`,
      `mp-hover--${resolvedTheme.animations.hoverEffect}`,
      {
        'mp-site--full': fullPage,
        'mp-site--tablet': viewport === 'tablet',
        'mp-site--mobile': viewport === 'mobile',
        'mp-anim--off': !resolvedTheme.animations.enabled,
        'mp-anim--reduced': resolvedTheme.animations.respectReducedMotion,
        'mp-bg--animated':
          resolvedTheme.background.type === 'gradient' &&
          resolvedTheme.background.animatedGradient,
      },
    ]"
    :style="[rootCssVars, backgroundLayerStyle]"
  >
    <!-- Optional Background Video (HTTPS .mp4 / .webm only) -->
    <video
      v-if="
        resolvedTheme.background.type === 'video' &&
        safeDirectVideoSrc(resolvedTheme.background.videoUrl)
      "
      class="mp-site__video"
      autoplay
      muted
      loop
      playsinline
      :src="safeDirectVideoSrc(resolvedTheme.background.videoUrl)"
    />

    <!-- Optional Background Image / Video Overlay -->
    <div
      v-if="
        resolvedTheme.background.type === 'image' ||
        resolvedTheme.background.type === 'video'
      "
      class="mp-site__overlay"
      :style="{
        backgroundColor: resolvedTheme.background.overlayColor,
        opacity: resolvedTheme.background.overlayOpacity,
      }"
    />

    <div class="mp-site__content">
      <!-- Website Navigation Header -->
      <header class="mp-site-nav">
        <div class="mp-site-nav__inner">
          <a
            href="#hero"
            class="mp-site-nav__brand"
            @click.prevent="scrollToSection('#hero')"
          >
            {{
              str(heroSection?.content.fullName) ||
              title ||
              "MagicPortfolio"
            }}
          </a>

          <button
            type="button"
            class="mp-site-nav__burger"
            aria-label="Toggle navigation menu"
            @click="mobileMenuOpen = !mobileMenuOpen"
          >
            ☰
          </button>

          <nav
            :class="[
              'mp-site-nav__links',
              { 'mp-site-nav__links--open': mobileMenuOpen },
            ]"
            aria-label="Portfolio navigation"
          >
            <a
              v-for="sec in navSections"
              :key="sec.normalizedKey"
              :href="`#${sec.normalizedKey}`"
              class="mp-site-nav__link"
              @click.prevent="scrollToSection(`#${sec.normalizedKey}`)"
            >
              {{ sec.title }}
            </a>
          </nav>
        </div>
      </header>

      <!-- Hero Section -->
      <section
        v-if="heroSection"
        id="hero"
        :class="[
          'mp-site-hero',
          resolvedTheme.animations.enabled
            ? `mp-hero-anim--${resolvedTheme.animations.heroEntrance}`
            : '',
          { 'mp-hero--floating': resolvedTheme.animations.floatingHero },
        ]"
        :style="sectionStyle(heroSection.settings)"
      >
        <div class="mp-container mp-site-hero__grid">
          <div class="mp-site-hero__text">
            <span
              v-if="str(heroSection.content.availabilityBadge)"
              class="mp-hero-badge"
            >
              {{ str(heroSection.content.availabilityBadge) }}
            </span>
            <h1 class="mp-hero-title">
              {{
                str(heroSection.content.fullName) ||
                title ||
                "Welcome to My Portfolio"
              }}
            </h1>
            <p
              v-if="str(heroSection.content.headline)"
              class="mp-hero-headline"
            >
              {{ str(heroSection.content.headline) }}
            </p>
            <p
              v-if="str(heroSection.content.tagline)"
              class="mp-hero-tagline"
            >
              {{ str(heroSection.content.tagline) }}
            </p>

            <div class="mp-hero-ctas">
              <a
                v-if="str(heroSection.content.ctaPrimaryLabel)"
                :href="safeExternalHref(heroSection.content.ctaPrimaryTarget) || '#projects'"
                class="mp-cta mp-cta--primary"
                @click.prevent="
                  scrollToSection(
                    str(heroSection.content.ctaPrimaryTarget) || '#projects'
                  )
                "
              >
                {{ str(heroSection.content.ctaPrimaryLabel) }}
              </a>
              <a
                v-if="str(heroSection.content.ctaSecondaryLabel)"
                :href="safeExternalHref(heroSection.content.ctaSecondaryTarget) || '#contact'"
                class="mp-cta mp-cta--secondary"
                @click.prevent="
                  scrollToSection(
                    str(heroSection.content.ctaSecondaryTarget) || '#contact'
                  )
                "
              >
                {{ str(heroSection.content.ctaSecondaryLabel) }}
              </a>
            </div>
          </div>

          <div
            v-if="assetSrc(heroSection.content.avatarAssetId)"
            class="mp-site-hero__media"
          >
            <img
              :src="assetSrc(heroSection.content.avatarAssetId)"
              alt="Profile photo"
              class="mp-hero-avatar"
            />
          </div>
        </div>
      </section>

      <!-- Website Body Sections -->
      <main class="mp-site-main">
        <section
          v-for="section in bodySections"
          :id="section.normalizedKey"
          :key="section.normalizedKey"
          :data-section-key="section.normalizedKey"
          :class="[
            'mp-site-sec',
            `mp-sec-pad--${section.settings?.padding || 'normal'}`,
            `mp-sec-var--${section.settings?.layoutVariant || 'default'}`,
            resolvedTheme.animations.enabled &&
            resolvedTheme.animations.sectionReveal !== 'none'
              ? [
                  `mp-rev--${resolvedTheme.animations.sectionReveal}`,
                  {
                    'mp-rev--visible': revealedKeys.has(section.normalizedKey),
                  },
                ]
              : '',
          ]"
          :style="sectionStyle(section.settings)"
        >
          <div class="mp-container">
            <h2 class="mp-sec-title">{{ section.title }}</h2>

            <!-- About -->
            <div v-if="section.normalizedKey === 'about'" class="mp-about">
              <p class="mp-body-copy">
                {{
                  str(section.content.text) ||
                  "Tell visitors about your craft, background, and what drives your work."
                }}
              </p>
              <div
                v-if="strArray(section.content.highlights).length > 0"
                class="mp-highlights"
              >
                <span
                  v-for="(hl, idx) in strArray(section.content.highlights)"
                  :key="idx"
                  class="mp-highlight-pill"
                >
                  {{ hl }}
                </span>
              </div>
            </div>

            <!-- Skills -->
            <div
              v-else-if="section.normalizedKey === 'skills'"
              class="mp-skill-grid"
            >
              <span
                v-for="(skill, idx) in strArray(section.content.items)"
                :key="`${skill}-${idx}`"
                class="mp-skill-chip"
                :style="
                  resolvedTheme.animations.staggerCards
                    ? { animationDelay: `${idx * 40}ms` }
                    : undefined
                "
              >
                {{ skill }}
              </span>
            </div>

            <!-- Projects Gallery -->
            <div
              v-else-if="section.normalizedKey === 'projects'"
              class="mp-card-grid"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item mp-project-card"
                :style="
                  resolvedTheme.animations.staggerCards
                    ? { transitionDelay: `${idx * 50}ms` }
                    : undefined
                "
              >
                <img
                  v-if="assetSrc(item.imageAssetId)"
                  :src="assetSrc(item.imageAssetId)"
                  :alt="str(item.name) || 'Project image'"
                  class="mp-project-img"
                />
                <div class="mp-project-body">
                  <div class="mp-card-head">
                    <h3>{{ str(item.name) || "Featured Project" }}</h3>
                    <a
                      v-if="safeExternalHref(item.url)"
                      :href="safeExternalHref(item.url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="mp-inline-link"
                    >
                      Live / Code ↗
                    </a>
                  </div>
                  <p v-if="str(item.description)" class="mp-body-copy">
                    {{ str(item.description) }}
                  </p>
                  <div
                    v-if="strArray(item.technologies).length > 0"
                    class="mp-skill-grid"
                  >
                    <span
                      v-for="(tech, tIdx) in strArray(item.technologies)"
                      :key="tIdx"
                      class="mp-skill-chip"
                    >
                      {{ tech }}
                    </span>
                  </div>
                </div>
              </article>
            </div>

            <!-- Services -->
            <div
              v-else-if="section.normalizedKey === 'services'"
              class="mp-card-grid"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item"
              >
                <div class="mp-card-head">
                  <h3>{{ str(item.title) || "Service" }}</h3>
                  <span v-if="str(item.priceLabel)" class="mp-accent-tag">
                    {{ str(item.priceLabel) }}
                  </span>
                </div>
                <p v-if="str(item.description)" class="mp-body-copy">
                  {{ str(item.description) }}
                </p>
              </article>
            </div>

            <!-- Experience -->
            <div
              v-else-if="section.normalizedKey === 'experience'"
              class="mp-timeline"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item mp-timeline-item"
              >
                <div class="mp-card-head">
                  <h3>{{ str(item.role) || "Role" }}</h3>
                  <span v-if="str(item.period)" class="mp-muted">
                    {{ str(item.period) }}
                  </span>
                </div>
                <p
                  v-if="str(item.company) || str(item.location)"
                  class="mp-muted"
                >
                  {{
                    [str(item.company), str(item.location)]
                      .filter(Boolean)
                      .join(" · ")
                  }}
                </p>
                <p v-if="str(item.description)" class="mp-body-copy">
                  {{ str(item.description) }}
                </p>
              </article>
            </div>

            <!-- Education -->
            <div
              v-else-if="section.normalizedKey === 'education'"
              class="mp-card-grid"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item"
              >
                <div class="mp-card-head">
                  <h3>{{ str(item.institution) || "Institution" }}</h3>
                  <span v-if="str(item.period)" class="mp-muted">
                    {{ str(item.period) }}
                  </span>
                </div>
                <p v-if="str(item.degree)" class="mp-body-copy">
                  {{ str(item.degree) }}
                </p>
              </article>
            </div>

            <!-- Achievements -->
            <div
              v-else-if="section.normalizedKey === 'achievements'"
              class="mp-card-grid"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item"
              >
                <p v-if="str(item.metric)" class="mp-metric">
                  {{ str(item.metric) }}
                </p>
                <h3>{{ str(item.title) || "Achievement" }}</h3>
                <p v-if="str(item.description)" class="mp-body-copy">
                  {{ str(item.description) }}
                </p>
              </article>
            </div>

            <!-- Certifications -->
            <div
              v-else-if="section.normalizedKey === 'certifications'"
              class="mp-card-grid"
            >
              <article
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item"
              >
                <h3>{{ str(item.name) }}</h3>
                <p v-if="str(item.issuer) || str(item.date)" class="mp-muted">
                  {{
                    [str(item.issuer), str(item.date)]
                      .filter(Boolean)
                      .join(" · ")
                  }}
                </p>
              </article>
            </div>

            <!-- Testimonials -->
            <div
              v-else-if="section.normalizedKey === 'testimonials'"
              class="mp-card-grid"
            >
              <blockquote
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                class="mp-card-item mp-quote"
              >
                <p class="mp-body-copy">“{{ str(item.quote) }}”</p>
                <footer class="mp-quote-author">
                  <strong>{{ str(item.author) }}</strong>
                  <span v-if="str(item.role)" class="mp-muted">
                    — {{ str(item.role) }}
                  </span>
                </footer>
              </blockquote>
            </div>

            <!-- Contact -->
            <div
              v-else-if="section.normalizedKey === 'contact'"
              class="mp-card-item mp-contact-box"
            >
              <h3>
                {{ str(section.content.heading) || "Let's work together" }}
              </h3>
              <p v-if="str(section.content.subheading)" class="mp-body-copy">
                {{ str(section.content.subheading) }}
              </p>
              <div class="mp-contact-meta">
                <span v-if="str(section.content.email)">
                  {{ str(section.content.email) }}
                </span>
                <span v-if="str(section.content.location)">
                  {{ str(section.content.location) }}
                </span>
              </div>
              <a
                v-if="str(section.content.email)"
                :href="`mailto:${str(section.content.email)}`"
                class="mp-cta mp-cta--primary"
              >
                {{ str(section.content.ctaLabel) || "Send Email" }}
              </a>
            </div>

            <!-- Social Links -->
            <div
              v-else-if="section.normalizedKey === 'links'"
              :class="['mp-social-list', `mp-social--${resolvedTheme.components.socialStyle}`]"
            >
              <a
                v-for="(item, idx) in objArray(section.content.items)"
                :key="idx"
                :href="safeExternalHref(item.url)"
                target="_blank"
                rel="noopener noreferrer"
                class="mp-social-link"
              >
                {{ str(item.label) || str(item.url) }}
              </a>
            </div>
          </div>
        </section>
      </main>

      <!-- Website Footer -->
      <footer class="mp-site-footer">
        <div class="mp-container mp-site-footer__inner">
          <p class="mp-muted">
            © {{ new Date().getFullYear() }}
            {{ str(heroSection?.content.fullName) || title || "MagicPortfolio" }}
          </p>
          <div v-if="linksSection" class="mp-footer-links">
            <a
              v-for="(item, idx) in objArray(linksSection.content.items).slice(0, 5)"
              :key="idx"
              :href="safeExternalHref(item.url)"
              target="_blank"
              rel="noopener noreferrer"
              class="mp-inline-link"
            >
              {{ str(item.label) || str(item.url) }}
            </a>
          </div>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.mp-site {
  position: relative;
  min-height: 36rem;
  overflow: hidden;
  border-radius: 0.75rem;
  border: 1px solid var(--pv-border);
  color: var(--pv-body-text);
  font-family: var(--pv-font);
  font-size: var(--pv-b-size);
  line-height: var(--pv-line-height);
  text-align: var(--pv-align);
}

.mp-site--full {
  min-height: 100vh;
  border-radius: 0;
  border: none;
}

.mp-site--tablet {
  max-width: 48rem;
  margin: 0 auto;
}

.mp-site--mobile {
  max-width: 24rem;
  margin: 0 auto;
}

.mp-site__video,
.mp-site__overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  z-index: 0;
}

.mp-site__content {
  position: relative;
  z-index: 1;
}

.mp-bg--animated {
  animation: mp-bg-shift 14s ease infinite;
}

@keyframes mp-bg-shift {
  0%,
  100% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
}

.mp-container {
  width: 100%;
  max-width: var(--pv-width);
  margin: 0 auto;
  padding-inline: var(--pv-pad);
}

/* Header & Navigation */
.mp-site-nav {
  border-bottom: 1px solid var(--pv-border);
  backdrop-filter: blur(10px);
}

.mp-hdr--sticky .mp-site-nav {
  position: sticky;
  top: 0;
  z-index: 10;
  background: color-mix(in srgb, var(--pv-page-bg) 82%, transparent);
}

.mp-hdr--floating .mp-site-nav {
  margin: 1rem auto 0;
  max-width: var(--pv-width);
  border: 1px solid var(--pv-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--pv-surface-bg) 88%, transparent);
}

.mp-site-nav__inner {
  max-width: var(--pv-width);
  margin: 0 auto;
  padding: 0.9rem var(--pv-pad);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.mp-hdr--centered .mp-site-nav__inner {
  flex-direction: column;
}

.mp-site-nav__brand {
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--pv-heading-text);
  text-decoration: none;
}

.mp-site-nav__burger {
  display: none;
  border: 1px solid var(--pv-border);
  background: var(--pv-surface-bg);
  color: var(--pv-heading-text);
  border-radius: 0.375rem;
  padding: 0.25rem 0.55rem;
  cursor: pointer;
}

.mp-site-nav__links {
  display: flex;
  flex-wrap: wrap;
  gap: 1.1rem;
}

.mp-site-nav__link {
  color: var(--pv-body-text);
  font-size: 0.9rem;
  font-weight: 500;
  text-decoration: none;
}

.mp-site-nav__link:hover {
  color: var(--pv-accent);
}

.mp-site--mobile .mp-site-nav__burger {
  display: inline-flex;
}

.mp-site--mobile .mp-site-nav__links {
  display: none;
  width: 100%;
  flex-direction: column;
  padding-top: 0.5rem;
}

.mp-site--mobile .mp-site-nav__links--open {
  display: flex;
}

/* Hero Section */
.mp-site-hero {
  padding-block: clamp(3rem, 6vw, 5.5rem);
}

.mp-site-hero__grid {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 2rem;
}

.mp-site--mobile .mp-site-hero__grid {
  grid-template-columns: 1fr;
}

.mp-hero-badge {
  display: inline-block;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--pv-accent);
  color: var(--pv-accent);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  margin-bottom: 0.85rem;
}

.mp-hero-title {
  margin: 0;
  color: var(--pv-heading-text);
  font-size: var(--pv-h-size);
  font-weight: var(--pv-h-weight);
  line-height: 1.12;
}

.mp-hero-headline {
  margin: 0.65rem 0 0;
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--pv-accent);
}

.mp-hero-tagline {
  margin: 0.75rem 0 0;
  max-width: 40rem;
  color: var(--pv-body-text);
}

.mp-hero-ctas {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.mp-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--pv-btn-radius);
  font-weight: 600;
  text-decoration: none;
  transition: transform var(--pv-anim-dur) ease, opacity 0.15s ease;
}

.mp-btn-sz--sm .mp-cta {
  padding: 0.45rem 0.9rem;
  font-size: 0.85rem;
}

.mp-btn-sz--md .mp-cta {
  padding: 0.65rem 1.25rem;
  font-size: 0.9375rem;
}

.mp-btn-sz--lg .mp-cta {
  padding: 0.85rem 1.6rem;
  font-size: 1rem;
}

.mp-cta--primary {
  background: var(--pv-button-bg);
  color: var(--pv-button-text);
}

.mp-cta--secondary {
  border: 1px solid var(--pv-border);
  background: var(--pv-surface-bg);
  color: var(--pv-heading-text);
}

.mp-hero-avatar {
  width: 9rem;
  height: 9rem;
  object-fit: cover;
  border: 3px solid var(--pv-accent);
}

.mp-img-sh--circle .mp-hero-avatar {
  border-radius: 999px;
}

.mp-img-sh--rounded .mp-hero-avatar {
  border-radius: 1rem;
}

.mp-img-sh--square .mp-hero-avatar {
  border-radius: 0.25rem;
}

/* Sections & Grids */
.mp-site-sec {
  padding-block: var(--pv-spacing);
}

.mp-sec-pad--compact {
  padding-block: 1.75rem;
}

.mp-sec-pad--relaxed {
  padding-block: 5rem;
}

.mp-sec-var--centered .mp-container {
  text-align: center;
}

.mp-sec-title {
  margin: 0 0 1.5rem;
  color: var(--pv-heading-text);
  font-size: 1.5rem;
  font-weight: var(--pv-h-weight);
}

.mp-card-grid {
  display: grid;
  grid-template-columns: repeat(var(--pv-cols), minmax(0, 1fr));
  gap: 1.5rem;
  align-items: stretch;
}

.mp-site--tablet .mp-card-grid {
  grid-template-columns: repeat(min(2, var(--pv-cols)), minmax(0, 1fr));
}

.mp-site--mobile .mp-card-grid {
  grid-template-columns: 1fr;
}

@media (max-width: 900px) {
  .mp-card-grid {
    grid-template-columns: repeat(min(2, var(--pv-cols)), minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .mp-card-grid,
  .mp-site-hero__grid {
    grid-template-columns: 1fr;
  }
}

.mp-card-item {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--pv-surface-bg);
  border: var(--pv-card-border-width) solid var(--pv-border);
  border-radius: var(--pv-card-radius);
  box-shadow: var(--pv-card-shadow);
  padding: 1.35rem;
  transition: transform var(--pv-anim-dur) ease, box-shadow var(--pv-anim-dur) ease,
    border-color var(--pv-anim-dur) ease;
}

.mp-hover--lift .mp-card-item:hover {
  transform: translateY(-4px);
}

.mp-hover--scale .mp-card-item:hover {
  transform: scale(1.02);
}

.mp-hover--glow .mp-card-item:hover {
  border-color: var(--pv-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--pv-accent) 25%, transparent);
}

.mp-project-card {
  padding: 0;
  overflow: hidden;
}

.mp-project-img {
  width: 100%;
  height: 11rem;
  object-fit: cover;
  display: block;
}

.mp-project-body {
  flex: 1;
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mp-project-body .mp-skill-grid {
  margin-top: auto;
  padding-top: 0.35rem;
}

.mp-card-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem 0.75rem;
}

.mp-inline-link,
.mp-accent-tag {
  flex-shrink: 0;
}

.mp-card-head h3,
.mp-card-item h3 {
  margin: 0;
  color: var(--pv-heading-text);
  font-size: 1.1rem;
}

.mp-body-copy {
  margin: 0.35rem 0 0;
  white-space: pre-line;
}

.mp-muted {
  margin: 0.2rem 0 0;
  opacity: 0.78;
  font-size: 0.875rem;
}

.mp-inline-link {
  color: var(--pv-accent);
  font-weight: 600;
  font-size: 0.875rem;
  text-decoration: none;
}

.mp-skill-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.mp-skill-chip,
.mp-highlight-pill,
.mp-accent-tag {
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--pv-border);
  background: var(--pv-surface-bg);
  font-size: 0.85rem;
  font-weight: 500;
}

.mp-highlights {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
}

.mp-timeline {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mp-tpl--software-engineer .mp-timeline-item {
  border-left: 3px solid var(--pv-accent);
}

.mp-metric {
  margin: 0 0 0.25rem;
  font-size: 1.75rem;
  font-weight: 800;
  color: var(--pv-accent);
}

.mp-quote {
  margin: 0;
}

.mp-quote-author {
  margin-top: 0.75rem;
  font-size: 0.875rem;
}

.mp-contact-box {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.75rem;
}

.mp-contact-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  font-size: 0.9rem;
}

.mp-social-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.mp-social-link {
  padding: 0.45rem 0.95rem;
  border-radius: var(--pv-btn-radius);
  border: 1px solid var(--pv-accent);
  color: var(--pv-accent);
  font-weight: 600;
  text-decoration: none;
}

.mp-site-footer {
  border-top: 1px solid var(--pv-border);
  padding-block: 1.75rem;
}

.mp-site-footer__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.mp-footer-links {
  display: flex;
  gap: 1rem;
}

/* Animations */
.mp-hero-anim--fade {
  animation: mp-fade var(--pv-anim-dur) ease both;
}

.mp-hero-anim--slide-up {
  animation: mp-slide-up var(--pv-anim-dur) ease both;
}

.mp-hero-anim--zoom {
  animation: mp-zoom var(--pv-anim-dur) ease both;
}

.mp-hero--floating .mp-hero-avatar {
  animation: mp-float 5s ease-in-out infinite;
}

.mp-rev--fade-up {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity var(--pv-anim-dur) ease var(--pv-anim-delay),
    transform var(--pv-anim-dur) ease var(--pv-anim-delay);
}

.mp-rev--slide-in {
  opacity: 0;
  transform: translateX(-18px);
  transition: opacity var(--pv-anim-dur) ease var(--pv-anim-delay),
    transform var(--pv-anim-dur) ease var(--pv-anim-delay);
}

.mp-rev--visible {
  opacity: 1;
  transform: none;
}

@keyframes mp-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes mp-slide-up {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes mp-zoom {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes mp-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mp-anim--reduced *,
  .mp-anim--reduced {
    animation: none !important;
    transition: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
}
</style>
