import { describe, expect, it } from "vitest";
import {
  computeAspectRatioFromDimensions,
  countVideoEmbedsInMarkdown,
  parseBareVideoLink,
  parseVideoMarkdownLink,
  resolveVideoEmbedFromUrl,
  sanitizeFps,
  sanitizeVideoTitle,
  serializeVideoMarkdown,
} from "./videoEmbeds";

describe("videoEmbeds - URL resolution & provider allowlist", () => {
  it("normalizes YouTube watch, embed, youtube-nocookie, youtu.be, live, and Shorts URLs", () => {
    expect(
      resolveVideoEmbedFromUrl("https://www.youtube.com/watch?v=W4LvgKvMwTY&t=1m30s")
    ).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/watch?v=W4LvgKvMwTY&t=90s",
      embedUrl: "https://www.youtube-nocookie.com/embed/W4LvgKvMwTY?rel=0&playsinline=1&start=90",
      aspect: "landscape",
    });

    expect(
      resolveVideoEmbedFromUrl("https://www.youtube-nocookie.com/embed/AiCSR-BFpL4?start=12&wmode=transparent")
    ).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/watch?v=AiCSR-BFpL4&t=12s",
      embedUrl: "https://www.youtube-nocookie.com/embed/AiCSR-BFpL4?rel=0&playsinline=1&start=12",
      aspect: "landscape",
    });

    expect(resolveVideoEmbedFromUrl("https://youtu.be/J7-0pas72KI")).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/watch?v=J7-0pas72KI",
      embedUrl: "https://www.youtube-nocookie.com/embed/J7-0pas72KI?rel=0&playsinline=1",
    });

    expect(
      resolveVideoEmbedFromUrl("https://www.youtube.com/shorts/fiAmFrRsh0k")
    ).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/shorts/fiAmFrRsh0k",
      embedUrl: "https://www.youtube-nocookie.com/embed/fiAmFrRsh0k?rel=0&playsinline=1",
      aspect: "portrait",
    });

    // Channel/playlist URLs are not embeddable single videos
    expect(resolveVideoEmbedFromUrl("https://www.youtube.com/@ByteByteGo")).toBeNull();
    expect(resolveVideoEmbedFromUrl("https://www.youtube.com/c/TechWorldwithNana")).toBeNull();
  });

  it("normalizes Vimeo (including unlisted privacy hashes), Loom, Streamable, Dailymotion, and Embedly wrappers", () => {
    expect(
      resolveVideoEmbedFromUrl("https://player.vimeo.com/video/1255372346?h=abcdef1234")
    ).toMatchObject({
      provider: "vimeo",
      canonicalUrl: "https://vimeo.com/1255372346/abcdef1234",
      embedUrl: "https://player.vimeo.com/video/1255372346?dnt=1&title=0&byline=0&portrait=0&h=abcdef1234",
    });

    expect(
      resolveVideoEmbedFromUrl("https://www.loom.com/share/a1b2c3d4e5f60718293a4b5c6d7e8f90")
    ).toMatchObject({
      provider: "loom",
      embedUrl: "https://www.loom.com/embed/a1b2c3d4e5f60718293a4b5c6d7e8f90",
    });

    expect(resolveVideoEmbedFromUrl("https://streamable.com/abc123")).toMatchObject({
      provider: "streamable",
      embedUrl: "https://streamable.com/e/abc123",
    });
    expect(resolveVideoEmbedFromUrl("https://streamable.com/about")).toBeNull();

    expect(
      resolveVideoEmbedFromUrl("https://www.dailymotion.com/video/x8abcde_sample-slug")
    ).toMatchObject({
      provider: "dailymotion",
      embedUrl: "https://geo.dailymotion.com/player.html?video=x8abcde",
    });

    // Medium Embedly proxy unwrap
    expect(
      resolveVideoEmbedFromUrl(
        "https://cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2F6VpX_WSRvJ4&display_name=YouTube"
      )
    ).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/watch?v=6VpX_WSRvJ4",
    });
  });

  it("resolves native HTML5 video URLs with relative bases, posters, and aspect ratios", () => {
    const dims = computeAspectRatioFromDimensions("1920", "1040");
    expect(dims).toEqual({ aspectRatio: "1920/1040", portrait: false });

    const embed = resolveVideoEmbedFromUrl("demo.mp4?v=889323e4", {
      baseUrl: "https://eieio.games/shellvetica",
      posterUrl: "/poster.jpg",
      aspectRatio: dims.aspectRatio,
      forceNative: true,
    });

    expect(embed).toMatchObject({
      provider: "native",
      canonicalUrl: "https://eieio.games/demo.mp4?v=889323e4",
      embedUrl: "https://eieio.games/demo.mp4?v=889323e4",
      posterUrl: "https://eieio.games/poster.jpg",
      aspectRatio: "1920/1040",
      aspect: "landscape",
    });
  });

  it("rejects arbitrary untrusted iframe domains and unsafe protocols", () => {
    expect(resolveVideoEmbedFromUrl("javascript:alert(1)")).toBeNull();
    expect(resolveVideoEmbedFromUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(resolveVideoEmbedFromUrl("https://evil.example.com/embed/123")).toBeNull();
    expect(
      resolveVideoEmbedFromUrl(
        "https://www.mcall.com/2026/11/18/some-post/embed/#?secret=123"
      )
    ).toBeNull();
    expect(
      resolveVideoEmbedFromUrl("https://evil.example.com/embed/123", {
        forceNative: false,
      })
    ).toBeNull();
  });
});

describe("videoEmbeds - Markdown serialization & parsing roundtrip", () => {
  it("round-trips native and portrait embeds through pure CommonMark link syntax", () => {
    const nativeEmbed = resolveVideoEmbedFromUrl(
      "https://cdn.arstechnica.net/wp-content/uploads/2026/12/clip.mp4?_=1",
      {
        title: "Animal Oddballs clip",
        posterUrl: "https://images.example.com/poster.jpg",
        aspectRatio: "1920/1040",
        forceNative: true,
      }
    )!;

    const md = serializeVideoMarkdown(nativeEmbed);
    expect(md).toBe(
      '[Animal Oddballs clip](https://cdn.arstechnica.net/wp-content/uploads/2026/12/clip.mp4?_=1 "daybreak-video type=native ratio=1920/1040 poster=https%3A%2F%2Fimages.example.com%2Fposter.jpg")'
    );
    expect(countVideoEmbedsInMarkdown(md)).toBe(1);

    const parsed = parseVideoMarkdownLink(
      "https://cdn.arstechnica.net/wp-content/uploads/2026/12/clip.mp4?_=1",
      'daybreak-video type=native ratio=1920/1040 poster=https%3A%2F%2Fimages.example.com%2Fposter.jpg',
      "Animal Oddballs clip"
    );
    expect(parsed).toEqual(nativeEmbed);

    // Native video with loop & fps metadata (e.g. microscopy / scientific clips)
    const loopFpsEmbed = resolveVideoEmbedFromUrl(
      "https://reprogeneticsinstitute.org/videos/renda2022-video-s4-prc1.mp4",
      {
        posterUrl: "https://reprogeneticsinstitute.org/videos/renda2022-video-s4-prc1.jpg",
        forceNative: true,
        loop: true,
        fps: 16,
      }
    )!;
    const loopFpsMd = serializeVideoMarkdown(loopFpsEmbed);
    expect(loopFpsMd).toContain("loop=1 fps=16");
    expect(
      parseVideoMarkdownLink(
        loopFpsEmbed.canonicalUrl,
        'daybreak-video type=native loop=1 fps=16 poster=https%3A%2F%2Freprogeneticsinstitute.org%2Fvideos%2Frenda2022-video-s4-prc1.jpg',
        "Video"
      )
    ).toEqual(loopFpsEmbed);

    expect(sanitizeFps(16)).toBe(16);
    expect(sanitizeFps("29.97")).toBe(29.97);
    expect(sanitizeFps(0)).toBeUndefined();
    expect(sanitizeFps(999)).toBeUndefined();
  });

  it("strips generic boilerplate titles and distinguishes bare/watch-placeholder links from prose links", () => {
    expect(sanitizeVideoTitle("YouTube video player")).toBeUndefined();
    expect(sanitizeVideoTitle("Vimeo video")).toBeUndefined();
    expect(sanitizeVideoTitle("What Is the Greenhouse Effect?")).toBe(
      "What Is the Greenhouse Effect?"
    );

    expect(
      parseBareVideoLink(
        "https://www.youtube.com/watch?v=J7-0pas72KI",
        "https://www.youtube.com/watch?v=J7-0pas72KI"
      )
    ).toMatchObject({ provider: "youtube" });

    expect(
      parseBareVideoLink("https://youtu.be/6G1g40eZUls", "Watch On")
    ).toMatchObject({
      provider: "youtube",
      canonicalUrl: "https://www.youtube.com/watch?v=6G1g40eZUls",
    });

    // Prose anchor text must NOT auto-convert into a video embed
    expect(
      parseBareVideoLink(
        "https://www.youtube.com/watch?v=J7-0pas72KI",
        "A supercut of movie & TV whispers"
      )
    ).toBeNull();
  });
});
