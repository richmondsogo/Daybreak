export type HttpFetchResult = {
  html: string;
  httpStatus: number;
  contentType?: string;
  finalUrl?: string;
};

export type HttpFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
};

export type HttpFetchFn = (
  url: string,
  options?: HttpFetchOptions
) => Promise<HttpFetchResult>;

async function readResponseText(
  response: Response,
  maxBytes?: number
): Promise<string> {
  if (!maxBytes || maxBytes <= 0 || !response.body) {
    return response.text();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (totalBytes < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const remaining = maxBytes - totalBytes;
        const slice =
          value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        totalBytes += slice.byteLength;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }

  return Buffer.concat(chunks).toString("utf8");
}

export async function httpFetch(
  url: string,
  options?: HttpFetchOptions
): Promise<HttpFetchResult> {
  const timeoutMs = options?.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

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

    const html = await readResponseText(response, options?.maxBytes);
    return {
      html,
      httpStatus: response.status,
      contentType: response.headers.get("content-type") ?? undefined,
      finalUrl: response.url || undefined,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Fetch timed out after ${timeoutMs}ms: ${url}`);
    }
    throw new Error(
      `Network failure fetching ${url}: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
