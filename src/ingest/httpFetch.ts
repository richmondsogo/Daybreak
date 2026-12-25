export type HttpFetchResult = {
  html: string;
  httpStatus: number;
  contentType?: string;
  finalUrl?: string;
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
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,application/rss+xml;q=0.8,application/atom+xml;q=0.8,*/*;q=0.7",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    const html = await response.text();
    return {
      html,
      httpStatus: response.status,
      contentType: response.headers.get("content-type") ?? undefined,
      finalUrl: response.url || undefined,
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
