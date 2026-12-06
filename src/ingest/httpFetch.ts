export type HttpFetchResult = {
  html: string;
  httpStatus: number;
  contentType?: string;
};

export type HttpFetchFn = (url: string) => Promise<HttpFetchResult>;

export async function httpFetch(url: string): Promise<HttpFetchResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; DaybreakReader/0.1; +https://daybreak-reader.vercel.app)",
        Accept:
          "text/html,application/xhtml+xml,application/xml,application/rss+xml,application/atom+xml;q=0.9,*/*;q=0.8",
      },
    });

    const html = await response.text();
    return {
      html,
      httpStatus: response.status,
      contentType: response.headers.get("content-type") ?? undefined,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Fetch timed out after 15000ms: ${url}`);
    }
    throw new Error(
      `Network failure fetching ${url}: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
