// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleVideo, VideoFallback } from "./article-video";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("article-video", () => {
  it("renders a privacy-enhanced iframe with strict-origin-when-cross-origin referrer policy", () => {
    const html = renderToStaticMarkup(
      <ArticleVideo
        provider="youtube"
        canonicalUrl="https://www.youtube.com/watch?v=W4LvgKvMwTY"
        embedUrl="https://www.youtube-nocookie.com/embed/W4LvgKvMwTY?rel=0&playsinline=1"
        title="YouTube video"
      />
    );

    expect(html).toContain("<iframe");
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('referrerPolicy="strict-origin-when-cross-origin"');
    expect(html).toContain("aspect-video");
    expect(html).not.toContain("<figcaption");
  });

  it("renders fallback immediately when embedUrl is unsafe or missing", () => {
    const html = renderToStaticMarkup(
      <ArticleVideo
        provider="native"
        embedUrl="javascript:alert(1)"
        canonicalUrl="https://example.com/demo.mp4"
        title="Demo clip"
      />
    );

    expect(html).not.toContain("<video");
    expect(html).not.toContain("<iframe");
    expect(html).toContain("Video unavailable");
    expect(html).toContain("Open original video");
  });

  it("renders VideoFallback with accessible group label", () => {
    const html = renderToStaticMarkup(
      <VideoFallback canonicalUrl="https://example.com/video.mp4" title="Spider clip" />
    );
    expect(html).toContain('aria-label="Video unavailable: Spider clip"');
    expect(html).toContain("Open original video");
  });

  describe("native video error fallback", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
    });

    afterEach(async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    });

    it("switches from <video> to VideoFallback when media loading fails", async () => {
      await act(async () => {
        root.render(
          <ArticleVideo
            provider="native"
            canonicalUrl="https://cdn.example.com/clip.mp4"
            embedUrl="https://cdn.example.com/clip.mp4"
            aspectRatio="1920/1040"
          />
        );
      });

      const video = container.querySelector("video");
      expect(video).not.toBeNull();

      await act(async () => {
        video!.dispatchEvent(new Event("error"));
      });

      expect(container.querySelector("video")).toBeNull();
      expect(container.textContent).toContain("Video unavailable");
      expect(container.querySelector('a[href="https://cdn.example.com/clip.mp4"]')).not.toBeNull();
    });
  });
});
