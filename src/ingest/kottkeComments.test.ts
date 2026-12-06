import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearKottkeCommentsCache,
  fetchKottkeComments,
  isKottkeArticleUrl,
  parseKottkeComments,
} from "./kottkeComments";

afterEach(() => {
  clearKottkeCommentsCache();
});

const SAMPLE_KOTTKE_HTML = `<!doctype html>
<html>
<body>
  <article>
    <p>Post body here.</p>
  </article>
  <div class="comments-contain">
    <div class="comment-contain" data-comment-id="19868" id="cmt-19868">
      <div class="comment-head">
        <span class="comment-author">@diorworthy</span>
        <span class="ch-via">reposted <a class="ch-repost-link" href="https://www.threads.com/@diorworthy/post/abc">on Threads</a></span>
        <time datetime="2026-12-04T19:51:00Z">Dec 4, 2026</time>
      </div>
      <div class="comment-text">
        <p>First <strong>comment</strong> with <a href="/26/12/link">relative link</a>.</p>
      </div>
      <div class="comment-text-clean">Hidden duplicate text</div>
      <div class="comment-actions"><button>Reply</button></div>
    </div>
    <div class="comment-contain reply-contain" id="cmt-reply-1">
      <div class="comment-head">
        <span class="comment-author">Jason Kottke</span>
        <time datetime="2026-12-04T20:15:00Z">Dec 4, 2026</time>
      </div>
      <div class="comment-text">
        <p>Thanks for reading!</p>
      </div>
    </div>
    <div class="comment-contain" data-comment-id="19870" id="cmt-19870">
      <div class="comment-head">
        <span class="comment-author">Empty User</span>
      </div>
      <div class="comment-text">   </div>
    </div>
  </div>
</body>
</html>`;

describe("isKottkeArticleUrl", () => {
  it("matches kottke.org and www.kottke.org HTTP(S) URLs only", () => {
    expect(isKottkeArticleUrl("https://kottke.org/26/12/0050090-post")).toBe(true);
    expect(isKottkeArticleUrl("https://www.kottke.org/26/12/0050090-post")).toBe(true);
    expect(isKottkeArticleUrl("https://medium.com/@author/post")).toBe(false);
    expect(isKottkeArticleUrl("javascript:alert(1)")).toBe(false);
    expect(isKottkeArticleUrl("not a url")).toBe(false);
  });
});

describe("parseKottkeComments", () => {
  it("extracts top-level comments, replies, repost attribution, and resolves links", () => {
    const postUrl = "https://kottke.org/26/12/0050090-post";
    const comments = parseKottkeComments(SAMPLE_KOTTKE_HTML, postUrl);

    expect(comments).toHaveLength(2);
    expect(comments[0]).toEqual({
      id: "19868",
      author: "@diorworthy",
      via: "on Threads",
      viaUrl: "https://www.threads.com/@diorworthy/post/abc",
      publishedAt: "2026-12-04T19:51:00Z",
      isReply: false,
      bodyMarkdown:
        "First **comment** with [relative link](https://kottke.org/26/12/link).",
    });
    expect(comments[1]).toEqual({
      id: "cmt-reply-1",
      author: "Jason Kottke",
      via: undefined,
      viaUrl: undefined,
      publishedAt: "2026-12-04T20:15:00Z",
      isReply: true,
      bodyMarkdown: "Thanks for reading!",
    });
  });
});

describe("fetchKottkeComments", () => {
  it("caches parsed comments and fails closed on non-2xx or rejected fetches", async () => {
    const postUrl = "https://kottke.org/26/12/0050090-post";
    const httpFetch = vi.fn(async () => ({
      html: SAMPLE_KOTTKE_HTML,
      httpStatus: 200,
    }));

    const first = await fetchKottkeComments(postUrl, { httpFetch });
    const second = await fetchKottkeComments(postUrl, { httpFetch });

    expect(first).toHaveLength(2);
    expect(second).toEqual(first);
    expect(httpFetch).toHaveBeenCalledTimes(1);

    const nonKottke = await fetchKottkeComments("https://example.com/post", {
      httpFetch,
    });
    expect(nonKottke).toEqual([]);

    const failStatusFetch = vi.fn(async () => ({ html: "", httpStatus: 500 }));
    expect(
      await fetchKottkeComments("https://kottke.org/26/12/error-post", {
        httpFetch: failStatusFetch,
      })
    ).toEqual([]);

    const throwingFetch = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(
      await fetchKottkeComments("https://kottke.org/26/12/timeout-post", {
        httpFetch: throwingFetch,
      })
    ).toEqual([]);
  });
});
