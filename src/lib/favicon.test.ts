import { describe, expect, it } from "vitest";
import { buildFaviconDataUri, buildFaviconSvg } from "./favicon";

describe("favicon generator", () => {
  it("renders a white tile with dark dawn ink in light online mode", () => {
    const svg = buildFaviconSvg({ theme: "light", status: "online" });
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#141414"');
    expect(svg).toContain('d="M8 18a8 8 0 0 1 16 0Z"');
    expect(svg).not.toContain("stroke-dasharray");
  });

  it("renders a black tile with light dawn ink in dark online mode", () => {
    const svg = buildFaviconSvg({ theme: "dark", status: "online" });
    expect(svg).toContain('fill="#0a0a0a"');
    expect(svg).toContain('fill="#fafafa"');
    expect(svg).toContain('d="M8 18a8 8 0 0 1 16 0Z"');
    expect(svg).not.toContain("stroke-dasharray");
  });

  it("renders a hollow muted sun and split horizon in offline mode while preserving theme tile color", () => {
    const lightOffline = buildFaviconSvg({ theme: "light", status: "offline" });
    expect(lightOffline).toContain('fill="#ffffff"');
    expect(lightOffline).toContain('fill="none"');
    expect(lightOffline).toContain('stroke="#737373"');
    expect(lightOffline).toContain('width="8" height="2"');
    expect(lightOffline).toContain('stroke-dasharray="4 2.5"');

    const darkOffline = buildFaviconSvg({ theme: "dark", status: "offline" });
    expect(darkOffline).toContain('fill="#0a0a0a"');
    expect(darkOffline).toContain('fill="none"');
    expect(darkOffline).toContain('stroke="#8a8a8a"');
    expect(darkOffline).toContain('width="8" height="2"');
  });

  it("encodes valid self-contained SVG data URIs", () => {
    const uri = buildFaviconDataUri({ theme: "dark", status: "offline" });
    expect(uri.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(uri)).toContain('viewBox="0 0 32 32"');
  });
});
