import type { MetadataRoute } from "next";

/**
 * Bulk AI crawlers and aggressive SEO scrapers that drive cold ISR writes
 * without bringing real readers. Legitimate search engines (Googlebot, Bingbot,
 * Applebot, DuckDuckBot) and social link previewers (facebookexternalhit,
 * Twitterbot, Slackbot, Discordbot, WhatsApp) remain allowed via the `*` rule.
 */
export const BLOCKED_CRAWLER_USER_AGENTS = [
  "meta-webindexer",
  "meta-externalagent",
  "meta-externalfetcher",
  "FacebookBot",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "CCBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "Bytespider",
  "Amazonbot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "Diffbot",
  "PetalBot",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "DataForSeoBot",
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: [...BLOCKED_CRAWLER_USER_AGENTS],
        disallow: "/",
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/offline", "/style-guide"],
      },
    ],
  };
}
