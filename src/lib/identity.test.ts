import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("identity", () => {
  const iconPath = path.resolve(process.cwd(), "src/app/icon.svg");
  const faviconPath = path.resolve(process.cwd(), "src/app/favicon.ico");

  it("src/app/icon.svg exists and renders white in light mode and black in dark mode", () => {
    expect(fs.existsSync(iconPath)).toBe(true);
    const content = fs.readFileSync(iconPath, "utf-8");
    expect(content).toContain('viewBox="0 0 32 32"');
    expect(content).toContain("prefers-color-scheme: dark");
    expect(content).toContain("fill: #ffffff");
    expect(content).toContain("fill: #0a0a0a");
  });

  it("src/app/favicon.ico does not exist", () => {
    expect(fs.existsSync(faviconPath)).toBe(false);
  });
});
