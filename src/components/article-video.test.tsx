// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ArticleVideo,
  VideoFallback,
  formatMediaTime,
  formatPlaybackRate,
  logSliderToRate,
} from "./article-video";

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

  it("formats media times, playback rates, and log2 speed slider detent accurately", () => {
    expect(formatMediaTime(0)).toBe("0:00");
    expect(formatMediaTime(122.4)).toBe("2:02");
    expect(formatMediaTime(3.65, true)).toBe("0:03.6");
    expect(formatPlaybackRate(1)).toBe("1×");
    expect(formatPlaybackRate(0.25)).toBe("0.25×");
    expect(formatPlaybackRate(2.5)).toBe("2.5×");

    // Magnetic detent around 1x (log2(1) === 0)
    expect(logSliderToRate(0.03)).toBe(1);
    expect(logSliderToRate(-0.04)).toBe(1);
    expect(logSliderToRate(1)).toBe(2);
    expect(logSliderToRate(-1)).toBe(0.5);
    expect(logSliderToRate(Math.log2(0.1))).toBe(0.1);
    expect(logSliderToRate(Math.log2(3))).toBe(3);
  });

  describe("Daybreak native video player interactions", () => {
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

    it("supports frame stepping with fps readout, speed changes, 1x reset, mute, and play/pause", async () => {
      await act(async () => {
        root.render(
          <ArticleVideo
            provider="native"
            canonicalUrl="https://reprogeneticsinstitute.org/videos/mitosis.mp4"
            embedUrl="https://reprogeneticsinstitute.org/videos/mitosis.mp4"
            loop={true}
            fps={16}
          />
        );
      });

      const video = container.querySelector("video") as HTMLVideoElement;
      expect(video).not.toBeNull();
      expect(video.loop).toBe(true);

      const playMock = vi.fn(() => Promise.resolve());
      const pauseMock = vi.fn();
      video.play = playMock;
      video.pause = pauseMock;
      Object.defineProperty(video, "duration", {
        configurable: true,
        value: 59 / 16,
      });

      await act(async () => {
        video.dispatchEvent(new Event("loadedmetadata"));
      });

      expect(container.textContent).toContain("frame 1 of 59");

      // Step forward one frame
      const stepNextBtn = container.querySelector(
        'button[aria-label="Step one frame forward"]'
      ) as HTMLButtonElement;
      await act(async () => {
        stepNextBtn.click();
      });
      expect(pauseMock).toHaveBeenCalled();
      expect(container.textContent).toContain("frame 2 of 59");

      // Step back one frame
      const stepPrevBtn = container.querySelector(
        'button[aria-label="Step one frame back"]'
      ) as HTMLButtonElement;
      await act(async () => {
        stepPrevBtn.click();
      });
      expect(container.textContent).toContain("frame 1 of 59");

      // Play button invokes video.play()
      const playBtn = container.querySelector(
        'button[aria-label="Play video"]'
      ) as HTMLButtonElement;
      await act(async () => {
        playBtn.click();
      });
      expect(playMock).toHaveBeenCalledTimes(1);

      // Reset button stays hidden at default 1x to avoid visual clutter
      expect(
        container.querySelector('button[aria-label="Reset playback speed to 1x"]')
      ).toBeNull();

      // Speed slider -> 0.5x reveals Reset button, clicking Reset returns to 1x
      const speedSlider = container.querySelector(
        'input[aria-label="Playback speed"]'
      ) as HTMLInputElement;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )!.set!;
        setter.call(speedSlider, "-1");
        speedSlider.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(video.playbackRate).toBe(0.5);
      expect(container.textContent).toContain("0.5×");

      const resetBtn = container.querySelector(
        'button[aria-label="Reset playback speed to 1x"]'
      ) as HTMLButtonElement;
      expect(resetBtn).not.toBeNull();
      await act(async () => {
        resetBtn.click();
      });
      expect(video.playbackRate).toBe(1);
      expect(container.textContent).toContain("1×");
      expect(
        container.querySelector('button[aria-label="Reset playback speed to 1x"]')
      ).toBeNull();

      // Mute toggle
      const muteBtn = container.querySelector(
        'button[aria-label="Mute video"]'
      ) as HTMLButtonElement;
      await act(async () => {
        muteBtn.click();
      });
      expect(video.muted).toBe(true);
    });

    it("resumes playback when scrubbing a playing video even if pointerup fires on window outside the slider", async () => {
      await act(async () => {
        root.render(
          <ArticleVideo
            provider="native"
            canonicalUrl="https://cdn.example.com/long.mp4"
            embedUrl="https://cdn.example.com/long.mp4"
          />
        );
      });

      const video = container.querySelector("video") as HTMLVideoElement;
      let pausedState = false;
      Object.defineProperty(video, "paused", {
        configurable: true,
        get: () => pausedState,
      });
      Object.defineProperty(video, "duration", {
        configurable: true,
        value: 120,
      });
      const playMock = vi.fn(() => {
        pausedState = false;
        return Promise.resolve();
      });
      const pauseMock = vi.fn(() => {
        pausedState = true;
      });
      video.play = playMock;
      video.pause = pauseMock;

      await act(async () => {
        video.dispatchEvent(new Event("loadedmetadata"));
      });

      const seekSlider = container.querySelector(
        'input[aria-label="Seek video"]'
      ) as HTMLInputElement;
      // Long videos scale step sensibly instead of tiny 0.01s increments
      expect(Number(seekSlider.step)).toBeGreaterThanOrEqual(0.5);

      await act(async () => {
        seekSlider.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      });
      expect(pauseMock).toHaveBeenCalledTimes(1);

      // Releasing pointer outside the slider on window still finishes scrub & resumes playback
      await act(async () => {
        window.dispatchEvent(new Event("pointerup"));
      });
      expect(playMock).toHaveBeenCalledTimes(1);
    });

    it("syncs duration on mount when media metadata is already ready before hydration", async () => {
      const originalDuration = Object.getOwnPropertyDescriptor(
        HTMLMediaElement.prototype,
        "duration"
      );
      Object.defineProperty(HTMLMediaElement.prototype, "duration", {
        configurable: true,
        get: () => 59 / 16,
      });

      try {
        await act(async () => {
          root.render(
            <ArticleVideo
              provider="native"
              canonicalUrl="https://reprogeneticsinstitute.org/videos/mitosis.mp4"
              embedUrl="https://reprogeneticsinstitute.org/videos/mitosis.mp4"
              fps={16}
            />
          );
        });

        expect(container.textContent).toContain("frame 1 of 59");
      } finally {
        if (originalDuration) {
          Object.defineProperty(
            HTMLMediaElement.prototype,
            "duration",
            originalDuration
          );
        }
      }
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
