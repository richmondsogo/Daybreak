import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface OgFontConfig {
  name: string;
  data: Buffer;
  style: "normal";
  weight: 400 | 600;
}

let cachedFontsPromise: Promise<OgFontConfig[]> | null = null;

/**
 * Loads Daybreak's local TTF font binaries once per process for `ImageResponse`.
 * Static literal paths ensure Vercel/Next.js output file tracing bundles every
 * font cleanly with zero runtime network requests.
 */
export function loadOgFonts(): Promise<OgFontConfig[]> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      readFile(join(process.cwd(), "src/lib/og/fonts/IBMPlexSans-Regular.ttf")),
      readFile(join(process.cwd(), "src/lib/og/fonts/IBMPlexSans-SemiBold.ttf")),
      readFile(join(process.cwd(), "src/lib/og/fonts/GeistMono-Regular.ttf")),
      readFile(join(process.cwd(), "src/lib/og/fonts/GeistMono-SemiBold.ttf")),
    ]).then(([plexRegular, plexSemiBold, geistRegular, geistSemiBold]) => [
      {
        name: "IBM Plex Sans",
        data: plexRegular,
        style: "normal",
        weight: 400,
      },
      {
        name: "IBM Plex Sans",
        data: plexSemiBold,
        style: "normal",
        weight: 600,
      },
      {
        name: "Geist Mono",
        data: geistRegular,
        style: "normal",
        weight: 400,
      },
      {
        name: "Geist Mono",
        data: geistSemiBold,
        style: "normal",
        weight: 600,
      },
    ]);
  }
  return cachedFontsPromise;
}
