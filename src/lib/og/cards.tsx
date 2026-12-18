import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/brand";
import {
  computeOgTitleSizing,
  formatArticleByline,
  truncateAtWordBoundary,
  type ArticleMetadataInput,
} from "@/lib/metadata";
import { getDisplaySubtitle } from "@/lib/getDisplaySubtitle";
import { loadOgFonts } from "./fonts";

export const OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const OG_IMAGE_CONTENT_TYPE = "image/png";

const COLOPHON = "┼──┼──┼──┼──┼──┼──┼──┼";
const SHORT_COLOPHON = "┼──┼──┼──┼";

// Daybreak's dark-first visual palette (mirrors globals.css dark tokens + Klein Periwinkle accent)
const COLORS = {
  bg: "#0a0a0a",
  ink: "#fafafa",
  muted: "#a1a1a1",
  subtle: "#525252",
  hairline: "rgba(255, 255, 255, 0.1)",
  accent: "#5c6bff",
} as const;

function DawnMarkSvg({ width = 32 }: { width?: number }) {
  const height = Math.round((width * 13.5) / 20);
  return (
    <svg
      width={width}
      height={height}
      viewBox="2 7 20 13.5"
      fill="none"
    >
      <path d="M4 15.5a8 8 0 0 1 16 0Z" fill={COLORS.ink} />
      <rect x="2" y="18" width="20" height="2.25" rx="1.125" fill={COLORS.accent} />
    </svg>
  );
}

/**
 * Architectural horizon backdrop echoing Daybreak's DawnMark, 404 illustration,
 * and Klein Periwinkle dawn glow — rendered with pure Satori-safe SVG primitives.
 */
function BrandDawnBackdrop() {
  // Subtle polar dot field emerging around the rising dawn arc on the right
  const dots: Array<{ cx: number; cy: number; opacity: number }> = [];
  const centerX = 990;
  const centerY = 528;
  const radii = [180, 224, 268, 312];
  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const r = radii[rIdx];
    const steps = 12 + rIdx * 3;
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI + (Math.PI * i) / steps;
      const cx = Math.round(centerX + Math.cos(angle) * r);
      const cy = Math.round(centerY + Math.sin(angle) * r);
      if (cx > 685 && cx < 1185 && cy > 90 && cy < 518) {
        const edgeFade = Math.sin((Math.PI * i) / steps);
        const radialFade = 1 - rIdx * 0.22;
        const opacity = Number((0.3 * edgeFade * radialFade).toFixed(2));
        if (opacity >= 0.05) {
          dots.push({ cx, cy, opacity });
        }
      }
    }
  }

  return (
    <svg
      width="1200"
      height="630"
      viewBox="0 0 1200 630"
      fill="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
      }}
    >
      <defs>
        <radialGradient id="brand-dawn-glow" cx="82%" cy="84%" r="50%">
          <stop offset="0%" stopColor={COLORS.accent} stopOpacity="0.25" />
          <stop offset="46%" stopColor={COLORS.accent} stopOpacity="0.08" />
          <stop offset="100%" stopColor={COLORS.accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id="brand-horizon-line"
          gradientUnits="userSpaceOnUse"
          x1="76"
          y1="528"
          x2="1156"
          y2="528"
        >
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="54%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="78%" stopColor={COLORS.accent} stopOpacity="0.45" />
          <stop offset="100%" stopColor={COLORS.accent} stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id="brand-sun-dome" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#fafafa" stopOpacity="0.16" />
          <stop offset="100%" stopColor={COLORS.accent} stopOpacity="0.04" />
        </linearGradient>
      </defs>

      {/* Whisper-soft Klein Periwinkle dawn atmosphere */}
      <rect width="1200" height="630" fill="url(#brand-dawn-glow)" />

      {/* Subtle atmospheric dot constellation above the right horizon */}
      {dots.map((dot, idx) => (
        <circle
          key={idx}
          cx={dot.cx}
          cy={dot.cy}
          r="1.75"
          fill="#a1a1a1"
          fillOpacity={dot.opacity}
        />
      ))}

      {/* Concentric outer dawn hairline arc */}
      <path
        d="M 838 528 A 152 152 0 0 1 1142 528"
        stroke={COLORS.accent}
        strokeOpacity="0.34"
        strokeWidth="1.25"
      />

      {/* Rising dawn semicircle echoing icon.svg */}
      <path
        d="M 892 528 A 98 98 0 0 1 1088 528 Z"
        fill="url(#brand-sun-dome)"
        stroke="#fafafa"
        strokeOpacity="0.2"
        strokeWidth="1.25"
      />

      {/* Editorial horizon rule */}
      <rect
        x="76"
        y="527.5"
        width="1080"
        height="1"
        fill="url(#brand-horizon-line)"
      />

      {/* Signature Klein Periwinkle bar aligned with the bottom baseline */}
      <rect
        x="874"
        y="546"
        width="232"
        height="4"
        rx="2"
        fill={COLORS.accent}
        fillOpacity="0.9"
      />
    </svg>
  );
}

function ArticleDawnBackdrop() {
  return (
    <svg
      width="1200"
      height="630"
      viewBox="0 0 1200 630"
      fill="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
      }}
    >
      <defs>
        <radialGradient id="article-dawn-glow" cx="92%" cy="100%" r="55%">
          <stop offset="0%" stopColor={COLORS.accent} stopOpacity="0.22" />
          <stop offset="50%" stopColor={COLORS.accent} stopOpacity="0.06" />
          <stop offset="100%" stopColor={COLORS.accent} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#article-dawn-glow)" />
    </svg>
  );
}

export function DaybreakBrandCard() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.bg,
        color: COLORS.ink,
        padding: "68px 76px",
        position: "relative",
        fontFamily: "IBM Plex Sans",
      }}
    >
      <BrandDawnBackdrop />

      {/* Top masthead */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "14px",
          position: "relative",
        }}
      >
        <DawnMarkSvg width={32} />
        <div
          style={{
            fontFamily: "Geist Mono",
            fontSize: 28,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            lineHeight: 1,
            color: COLORS.ink,
          }}
        >
          {APP_NAME.toLowerCase()}
        </div>
      </div>

      {/* Main editorial statement */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          maxWidth: "740px",
          marginTop: "-18px",
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 64,
            fontWeight: 600,
            lineHeight: 1.08,
            letterSpacing: "-0.035em",
            color: COLORS.ink,
          }}
        >
          <span>Good writing from</span>
          <span>across the web.</span>
        </div>

        <div
          style={{
            marginTop: "24px",
            fontSize: 25,
            fontWeight: 400,
            lineHeight: 1.45,
            color: COLORS.muted,
            maxWidth: "600px",
          }}
        >
          A quiet daily reader for essays, engineering, culture, and news.
        </div>
      </div>

      {/* Bottom colophon */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
        <div
          style={{
            fontFamily: "Geist Mono",
            fontSize: 18,
            fontWeight: 400,
            color: COLORS.subtle,
            letterSpacing: "0.02em",
          }}
        >
          {COLOPHON}
        </div>
      </div>
    </div>
  );
}

export function DaybreakArticleCard({
  article,
}: {
  article: ArticleMetadataInput;
}) {
  const titleSizing = computeOgTitleSizing(article.title ?? "Untitled");
  const rawSubtitle = getDisplaySubtitle(article);
  const subtitle = rawSubtitle
    ? truncateAtWordBoundary(rawSubtitle, 132)
    : null;
  const byline = formatArticleByline(article);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.bg,
        color: COLORS.ink,
        padding: "64px 76px",
        position: "relative",
        fontFamily: "IBM Plex Sans",
      }}
    >
      <ArticleDawnBackdrop />

      {/* Top masthead */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <DawnMarkSvg width={28} />
          <div
            style={{
              fontFamily: "Geist Mono",
              fontSize: 24,
              fontWeight: 600,
              letterSpacing: "-0.03em",
              lineHeight: 1,
              color: COLORS.ink,
            }}
          >
            {APP_NAME.toLowerCase()}
          </div>
        </div>
      </div>

      {/* Article headline & optional subtitle */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flexGrow: 1,
          paddingTop: "24px",
          paddingBottom: "24px",
          maxWidth: "1020px",
          position: "relative",
        }}
      >
        <div
          style={{
            fontSize: titleSizing.fontSize,
            fontWeight: 600,
            lineHeight: titleSizing.lineHeight,
            letterSpacing: "-0.03em",
            color: COLORS.ink,
          }}
        >
          {titleSizing.text}
        </div>

        {subtitle ? (
          <div
            style={{
              marginTop: "22px",
              fontSize: 24,
              fontWeight: 400,
              lineHeight: 1.42,
              color: COLORS.muted,
              maxWidth: "940px",
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>

      {/* Footer byline + signature colophon */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `1px solid ${COLORS.hairline}`,
          paddingTop: "26px",
          position: "relative",
        }}
      >
        <div
          style={{
            fontSize: 22,
            fontWeight: 400,
            color: COLORS.muted,
            maxWidth: "780px",
          }}
        >
          {byline ? truncateAtWordBoundary(byline, 68) : APP_NAME}
        </div>

        <div
          style={{
            fontFamily: "Geist Mono",
            fontSize: 16,
            fontWeight: 400,
            color: COLORS.subtle,
            letterSpacing: "0.02em",
          }}
        >
          {SHORT_COLOPHON}
        </div>
      </div>
    </div>
  );
}

export async function createBrandOgImageResponse(): Promise<ImageResponse> {
  const fonts = await loadOgFonts();
  return new ImageResponse(<DaybreakBrandCard />, {
    ...OG_IMAGE_SIZE,
    fonts,
  });
}

export async function createArticleOgImageResponse(
  article: ArticleMetadataInput | null | undefined
): Promise<ImageResponse> {
  const fonts = await loadOgFonts();
  const element = article ? (
    <DaybreakArticleCard article={article} />
  ) : (
    <DaybreakBrandCard />
  );
  return new ImageResponse(element, {
    ...OG_IMAGE_SIZE,
    fonts,
  });
}
