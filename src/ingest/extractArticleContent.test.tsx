import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { extractArticleContent, htmlFragmentToMarkdown } from "./extractArticleContent";
import {
  parseMp4FpsFromBuffer,
  resolveExternalVideoWidgets,
} from "./resolveExternalVideos";
import { remarkSubSup } from "../lib/remarkSubSup";
import { readFileSync } from "fs";
import { join } from "path";

describe("extractArticleContent", () => {
  it("extracts content from free-direct.html", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/free-direct.html"), "utf-8");
    const result = extractArticleContent(html, "https://medium.com/test");

    expect(result.contentMarkdown).toBeTruthy();
    expect(result.contentMarkdown.length).toBeGreaterThan(100);
    // free-direct is ~1500 words or so. 800-3000 is safe.
    expect(result.wordCount).toBeGreaterThan(800);
    expect(result.wordCount).toBeLessThan(3000);
    expect(result.title).toBeTruthy();
    expect(result.title).not.toMatch(/Sign in|Get started/i);
  });

  it("extracts content and strips chrome from member-freedium-mirror.html", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-freedium-mirror.html"), "utf-8");
    const result = extractArticleContent(html, "https://freedium-mirror.cfd/test");

    expect(result.contentMarkdown).toBeTruthy();
    // fetch-behavior.md noted ~1200 words. Let's assert a range 1000 - 1500.
    expect(result.wordCount).toBeGreaterThan(1000);
    expect(result.wordCount).toBeLessThan(1500);

    expect(result.contentMarkdown).not.toMatch(/Freedium beta/i);
    expect(result.contentMarkdown).not.toMatch(/remixContext/i);
  });

  it("does not crash on member-direct.html (locked)", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-direct.html"), "utf-8");
    expect(() => {
      extractArticleContent(html, "https://medium.com/test");
    }).not.toThrow();
  });

  it("removes innermost Freedium beta banners across nested and split spans without removing article body", () => {
    const html = `<!doctype html><html><body>
      <header><a class="brand"><span>Freedium</span> <span><sup>beta</sup></span></a></header>
      <article><h1>Test Story</h1><p>This is the real article body with enough words to parse cleanly.</p></article>
    </body></html>`;
    const result = extractArticleContent(html, "https://freedium-mirror.cfd/test-story");
    expect(result.contentMarkdown).toContain("This is the real article body");
    expect(result.contentMarkdown).not.toMatch(/Freedium/i);
  });

  it("promotes <picture>/<source srcset> and data-src lazy images and preserves <sup>/<sub>", () => {
    const html = `<!doctype html><html><body>
      <article>
        <h1>Science &amp; Images</h1>
        <img data-testid="authorPhoto" src="https://miro.medium.com/v2/resize:fill:64:64/avatar.png" alt="Author" />
        <p>Water is H<sub>2</sub>O and energy is mc<sup>2</sup> with enough surrounding prose to pass readability heuristics cleanly across multiple sentences.</p>
        <picture>
          <source srcset="https://miro.medium.com/v2/resize:fit:640/format:webp/1*hero.png 640w, https://miro.medium.com/v2/resize:fit:1400/format:webp/1*hero.png 1400w" type="image/webp" />
          <source data-testid="og" srcset="https://miro.medium.com/v2/resize:fit:640/1*hero.png 640w, https://miro.medium.com/v2/resize:fit:1400/1*hero.png 1400w" />
          <img alt="Hero" width="700" height="400" />
        </picture>
        <p>Another paragraph explaining the architecture diagram shown below in full detail so Readability keeps all figures.</p>
        <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/assets/diagram.png" alt="Diagram" />
      </article>
    </body></html>`;

    const result = extractArticleContent(html, "https://example.com/posts/science");
    expect(result.contentMarkdown).toContain("H<sub>2</sub>O");
    expect(result.contentMarkdown).toContain("mc<sup>2</sup>");
    expect(result.contentMarkdown).toContain("https://miro.medium.com/v2/resize:fit:1400/1*hero.png");
    expect(result.contentMarkdown).toContain("https://example.com/assets/diagram.png");
    expect(result.contentMarkdown).not.toContain("avatar.png");
    expect(result.contentMarkdown).not.toContain("data:image/gif");
  });

  it("extracts HTML tables into GFM markdown tables and renders them cleanly", () => {
    const html = `<!doctype html><html><body>
      <article>
        <h1>Benchmark Table</h1>
        <p>Comparing runtime latency and cost across models over repeated production requests.</p>
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th align="right">Latency (ms)</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><code>gpt-fast</code></td>
              <td align="right">120</td>
              <td>Supports A | B<sup>1</sup></td>
            </tr>
            <tr>
              <td><a href="https://example.com/slow">gpt-deep</a></td>
              <td align="right">840</td>
              <td>Higher accuracy</td>
            </tr>
          </tbody>
        </table>
      </article>
    </body></html>`;

    const extracted = extractArticleContent(html, "https://example.com/bench");
    const fragment = htmlFragmentToMarkdown(html, "https://example.com/bench");

    expect(fragment.contentMarkdown).toContain("| --- | ---: | --- |");

    for (const md of [extracted.contentMarkdown, fragment.contentMarkdown]) {
      expect(md).toContain("| Model | Latency (ms) | Notes |");
      expect(md).toContain("Supports A \\| B<sup>1</sup>");

      const rendered = renderToStaticMarkup(
        <ReactMarkdown remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkSubSup]}>
          {md}
        </ReactMarkdown>
      );
      expect(rendered).toContain("<table>");
      expect(rendered).toContain("<thead>");
      expect(rendered).toContain("<tbody>");
      expect(rendered).toContain("<sup>1</sup>");
    }

    const renderedFragment = renderToStaticMarkup(
      <ReactMarkdown remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkSubSup]}>
        {fragment.contentMarkdown}
      </ReactMarkdown>
    );
    expect(renderedFragment).toContain('style="text-align:right"');
  });

  it("strips skip links, site nav headers, contributor bios, and coupon footers while preserving high-res carousel photos", () => {
    const html = `<!doctype html><html><body>
      <div id="app-root">
        <p><a href="#main-content" data-testid="BasePageSkipLink">Skip to main content</a></p>
        <header data-testid="one-nav-container-header_menu">
          <nav><span>Menu</span><span>Account</span><span>MoreExpand</span></nav>
        </header>
        <main id="main-content">
          <article>
            <h1>Last-Minute Gift Guide</h1>
            <p>Every year I procrastinate until December and then scramble to order thoughtful gifts with same-day delivery across town.</p>
            <ul>
              <li>
                <h2>The Best Apple Watch</h2>
                <ul data-testid="carousel-list">
                  <li>
                    <a data-url-ref="affiliate" rel="sponsored" href="https://cna.st/p/tracking-junk" aria-hidden="true">
                      <picture>
                        <source media="(max-width: 767px)" srcset="https://media.wired.com/photos/1/4:3/w_320%2Cc_limit/watch.jpg 320w, https://media.wired.com/photos/1/4:3/w_640%2Cc_limit/watch.jpg 640w" />
                        <source media="(min-width: 768px)" srcset="https://media.wired.com/photos/1/4:3/w_640%2Cc_limit/watch.jpg 640w, https://media.wired.com/photos/1/4:3/w_1280%2Cc_limit/watch.jpg 1280w" />
                        <img src="https://media.wired.com/photos/1/4:3/w_640%2Cc_limit/watch.jpg" alt="Apple Watch Series 12" />
                      </picture>
                    </a>
                    <span>Photograph: Boutayna Chokrane</span>
                  </li>
                  <li>
                    <a data-url-ref="affiliate" rel="sponsored" href="https://cna.st/p/tracking-junk-2" aria-hidden="true">
                      <picture>
                        <img src="https://media.wired.com/photos/2/4:3/w_640%2Cc_limit/watch-side.jpg" alt="Watch side" />
                      </picture>
                    </a>
                    <span>Photograph: Boutayna Chokrane</span>
                  </li>
                </ul>
                <p>For iPhone users, the Apple Watch Series 12 brings fast charging, comprehensive health tracking, and a bright display.</p>
              </li>
            </ul>
            <div data-testid="Contributors">
              <img src="https://media.wired.com/photos/avatar/w_90%2Cc_limit/author.jpg" alt="" />
              <p>Louryn Strampe is a product writer at WIRED covering deals and gifts. Read More</p>
            </div>
            <div data-testid="ContentFooterBottom">
              <h2>Wired Coupons</h2>
              <p>Promo codes for shoppers.</p>
            </div>
          </article>
        </main>
      </div>
    </body></html>`;

    const result = extractArticleContent(html, "https://www.wired.com/gallery/uber-eats-last-minute-gifts");

    expect(result.contentMarkdown).not.toMatch(/Skip to main content/i);
    expect(result.contentMarkdown).not.toMatch(/\bMenu\b/);
    expect(result.contentMarkdown).not.toMatch(/\bMoreExpand\b/);
    expect(result.contentMarkdown).not.toMatch(/Wired Coupons/i);
    expect(result.contentMarkdown).not.toMatch(/Louryn Strampe is a product writer/i);
    expect(result.contentMarkdown).not.toContain("cna.st/p/");

    // Preserves the primary high-res (1280w) photo even though the wrapper had aria-hidden="true",
    // and collapses the duplicate second slide so the credit only appears once.
    expect(result.contentMarkdown).toContain(
      "https://media.wired.com/photos/1/4:3/w_1280%2Cc_limit/watch.jpg"
    );
    expect(result.contentMarkdown).not.toContain("watch-side.jpg");
    const creditMatches = result.contentMarkdown.match(/Photograph: Boutayna Chokrane/g) ?? [];
    expect(creditMatches).toHaveLength(1);
  });

  it("strips stray srcset width descriptors from img src and preserves lightbox figures", () => {
    const html = `<!doctype html><html><body>
      <article>
        <h1>Mars Odyssey Mission Ends</h1>
        <p>NASA's Mars Odyssey orbiter ran out of fuel this week after setting a 25-year spacecraft longevity record orbiting Mars.</p>
        <figure class="ars-wp-img-shortcode">
          <div>
            <div class="ars-lightbox">
              <div class="ars-lightbox-item">
                <a class="cursor-zoom-in" href="https://cdn.arstechnica.net/mars-full.jpg">
                  <img class="hidden" src="https://cdn.arstechnica.net/mars-small.jpg" alt="" />
                  <img src="https://cdn.arstechnica.net/mars-full.jpg 1200w" alt="Mars Odyssey views Olympus Mons" />
                </a>
              </div>
            </div>
          </div>
          <figcaption>Odyssey views Olympus Mons above the Martian horizon.</figcaption>
        </figure>
        <p>Engineers confirmed the spacecraft lost contact after exhausting its remaining hydrazine propellant in orbit.</p>
      </article>
    </body></html>`;

    const result = extractArticleContent(html, "https://arstechnica.com/space/mars-odyssey");
    expect(result.contentMarkdown).toContain("https://cdn.arstechnica.net/mars-full.jpg");
    expect(result.contentMarkdown).not.toContain("%201200w");
    expect(result.contentMarkdown).not.toContain("mars-small.jpg");
  });

  it("flattens <picture> whitespace so images never become indented code blocks and encodes parentheses in image URLs", () => {
    const html = `<!doctype html><html><body>
      <article>
        <h1>Bus Sign Goes Bork</h1>
        <p>An eagle-eyed reader spotted a bus display showing a BIOS setup menu instead of a route number.</p>
        <picture>
          <source srcset="https://image.example.com/bus-(front).jpg 960w" />
          
              <img src="https://image.example.com/bus-(front).jpg" alt="Bus display" />
        </picture>
        <p>Passengers were left wondering which stop Aptio Setup Utility corresponds to on the evening timetable.</p>
      </article>
    </body></html>`;

    const result = extractArticleContent(html, "https://www.theregister.com/offbeat/bus");
    expect(result.contentMarkdown).toContain(
      "![Bus display](https://image.example.com/bus-%28front%29.jpg)"
    );
    expect(result.contentMarkdown).not.toMatch(/^[ ]{4}!\[Bus display\]/m);
  });

  it("strips Lite CNN byline, timestamp, source, newsletter promo, and See Full Web Article chrome while preserving byline metadata", () => {
    const html = `<!doctype html><html><body>
      <div>
        <header class="header--lite">
          <a href="/" class="title">CNN</a>
          <span>12/10/2026</span>
        </header>
      </div>
      <div class="layout-article-elevate__lite">
        <section>
          <div class="headline--lite">
            <h2 class="headline">BepiColombo orbiters successfully separate around Mercury</h2>
            <p class="byline--lite"> By Jacopo Prisco, CNN </p>
            <p class="timestamp--lite"> Updated: 6:54 AM EST, Thu December 10, 2026 </p>
          </div>
        </section>
        <section>
          <article class="article--lite" role="main">
            <p class="source--lite"> Source: CNN </p>
            <p class="paragraph--lite">BepiColombo, only the third spacecraft to visit Mercury, has successfully split into two orbiters to begin science operations.</p>
            <p class="paragraph--lite">The probe, a joint effort between the European Space Agency and the Japan Aerospace Exploration Agency, entered orbit around Mercury on November 21.</p>
            <p class="editor-note--lite">Sign up for <a href="https://www.cnn.com/newsletters/wonder-theory">CNN’s Wonder Theory science newsletter</a>. Explore the universe with news on fascinating discoveries.</p>
            <p class="paragraph--lite"><a href="https://www.cnn.com/2026/12/10/science/bepicolombo-orbiters-separation-mercury">See Full Web Article</a></p>
          </article>
        </section>
      </div>
      <footer class="footer--lite">
        <p><a href="https://www.cnn.com/">Go to the full CNN experience</a></p>
      </footer>
    </body></html>`;

    const result = extractArticleContent(
      html,
      "https://lite.cnn.com/2026/12/10/science/bepicolombo-orbiters-separation-mercury"
    );

    expect(result.byline).toBe("Jacopo Prisco");
    expect(result.contentMarkdown).toContain("BepiColombo, only the third spacecraft to visit Mercury");
    expect(result.contentMarkdown).not.toMatch(/By Jacopo Prisco/i);
    expect(result.contentMarkdown).not.toMatch(/Updated:/i);
    expect(result.contentMarkdown).not.toMatch(/Source:\s*CNN/i);
    expect(result.contentMarkdown).not.toMatch(/Wonder Theory science newsletter/i);
    expect(result.contentMarkdown).not.toMatch(/See Full Web Article/i);
    expect(result.contentMarkdown).not.toMatch(/Go to the full CNN experience/i);
  });

  it("extracts MathJax CHTML values (LessWrong tables) and deduplicates KaTeX mathml", () => {
    const html = `
      <p>Results across personality traits:</p>
      <table class="editor-table">
        <tbody>
          <tr>
            <th><p>Personality Trait</p></th>
            <th><p>Estimated Effect</p></th>
            <th><p><span class="math-tex"><mjx-container class="MathJax" jax="CHTML" aria-label="p" role="math"><mjx-math><mjx-mi><mjx-c class="mjx-c1D45D"></mjx-c></mjx-mi></mjx-math></mjx-container></span></p></th>
            <th><p>Adjusted <span class="math-tex"><mjx-container class="MathJax" jax="CHTML" aria-label="p" role="math"><mjx-math><mjx-mi><mjx-c class="mjx-c1D45D"></mjx-c></mjx-mi></mjx-math></mjx-container></span></p></th>
          </tr>
          <tr>
            <td><p>Extraversion</p></td>
            <td><p><span class="math-tex"><mjx-container class="MathJax" jax="CHTML" aria-label="-0.76" role="math"><mjx-math><mjx-mo><mjx-c class="mjx-c2212"></mjx-c></mjx-mo><mjx-mn><mjx-c class="mjx-c30"></mjx-c></mjx-mn></mjx-math></mjx-container></span></p></td>
            <td><p><span class="math-tex"><mjx-container class="MathJax" jax="CHTML" aria-label="0.001" role="math"><mjx-math><mjx-mn><mjx-c class="mjx-c30"></mjx-c></mjx-mn></mjx-math></mjx-container></span></p></td>
            <td><p><span class="math-tex"><mjx-container class="MathJax" jax="CHTML" role="math"><mjx-math><mjx-mn><mjx-c class="mjx-c30"></mjx-c><mjx-c class="mjx-c2E"></mjx-c><mjx-c class="mjx-c30"></mjx-c><mjx-c class="mjx-c30"></mjx-c><mjx-c class="mjx-c35"></mjx-c></mjx-mn></mjx-math></mjx-container></span></p></td>
          </tr>
        </tbody>
      </table>
      <p>Fuel gain <span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">Q_{\\rm fuel}</annotation></semantics></math></span><span class="katex-html">Q<sub>fuel</sub></span></span> is key.</p>
    `;

    const result = htmlFragmentToMarkdown(html, "https://www.lesswrong.com/posts/test");
    expect(result.contentMarkdown).toContain("| Personality Trait | Estimated Effect | p | Adjusted p |");
    expect(result.contentMarkdown).toContain("| Extraversion | -0.76 | 0.001 | 0.005 |");
    expect(result.contentMarkdown).toContain("Fuel gain Q<sub>fuel</sub> is key.");
    expect(result.contentMarkdown).not.toContain("Q_{\\rm fuel}");
  });

  it("extracts LessWrong YouTube embeds (youtube-nocookie, data-oembed-url, inline fallback, and React SSR hidden chunks)", () => {
    const rssHtml = `
      <h1>1. Introduction</h1>
      <p>Here is the relevant excerpt with audio and captions:</p>
      <div class="youtube-preview">
        <iframe src="https://www.youtube-nocookie.com/embed/W4LvgKvMwTY" title="YouTube video" allowfullscreen></iframe>
      </div>
      <figure class="media">
        <div data-oembed-url="https://www.youtube.com/watch?v=_ox1gNp-k6I">
          <iframe src="https://www.youtube.com/embed/_ox1gNp-k6I" allow="autoplay"></iframe>
        </div>
      </figure>
      <p><iframe src="https://www.youtube.com/embed/6VpX_WSRvJ4" title="YouTube video player"></iframe><i><a href="https://www.youtube.com/v/6VpX_WSRvJ4">youtube</a></i></p>
      <iframe src="https://evil.example.com/tracker"></iframe>
    `;

    const rssResult = htmlFragmentToMarkdown(rssHtml, "https://www.lesswrong.com/posts/test");
    expect(rssResult.contentMarkdown).toMatch(/^# 1\\?\. Introduction/m);
    expect(rssResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=W4LvgKvMwTY "daybreak-video")'
    );
    expect(rssResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=_ox1gNp-k6I "daybreak-video")'
    );
    expect(rssResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=6VpX_WSRvJ4 "daybreak-video")'
    );
    expect(rssResult.contentMarkdown).not.toContain("evil.example.com");
    expect(rssResult.contentMarkdown).not.toMatch(/\[youtube\]/i);

    const ssrHtml = `<!doctype html><html><body>
      <div hidden id="S:2">
        <div id="postBody" class="PostsPage-postBody">
          <div class="PostsPage-postContent">
            <div class="commentOnSelection">
              <div id="postContent">
                <h1>Setup</h1>
                <p>Detailed essay body explaining how latent reasoning works across many steps of computation without generating intermediate tokens.</p>
                <div class="youtube-preview">
                  <iframe src="https://www.youtube-nocookie.com/embed/W4LvgKvMwTY" title="YouTube video"></iframe>
                </div>
                <p>Follow-up discussion explaining the experimental observations in full detail for readers.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </body></html>`;

    const ssrResult = extractArticleContent(ssrHtml, "https://www.lesswrong.com/posts/test");
    expect(ssrResult.contentMarkdown).toContain("# Setup");
    expect(ssrResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=W4LvgKvMwTY "daybreak-video")'
    );
  });

  it("extracts Ars Technica multi-section videos, Kottke Shorts/Vimeo/lite-youtube, native <video>, hero header videos, and Embedly wrappers", () => {
    const arsHtml = `<!doctype html><html><body>
      <article class="double-column">
        <div class="my-2.5"><div class="post-content">
          <p>Opening section introducing wild animal behaviors documented across five continents by filmmakers using underwater drones and macro cameras.</p>
          <figure class="ars-video">
            <div><div class="relative"><iframe src="https://www.youtube.com/embed/AiCSR-BFpL4?start=0&amp;wmode=transparent"></iframe></div></div>
          </figure>
        </div></div>
        <div class="ad-slot"><iframe id="google_ads_iframe_1" src="https://ads.example.com/frame"></iframe></div>
        <div class="mt-2.5"><div class="post-content">
          <p>Second section showcasing a spider clip below with rich natural history commentary from the narrator and scientists.</p>
          <div class="ars-wp-video-wrapper">
            <video width="1920" height="1040" controls><source type="video/mp4" src="https://cdn.arstechnica.net/clip.mp4?_=1" />Credit: NatGeo</video>
          </div>
          <p>Closing thoughts wrapping up why these unusual survival strategies evolved in extreme environments.</p>
        </div></div>
      </article>
    </body></html>`;

    const arsResult = extractArticleContent(arsHtml, "https://arstechnica.com/science/oddballs");
    expect(arsResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=AiCSR-BFpL4 "daybreak-video")'
    );
    expect(arsResult.contentMarkdown).toContain(
      '[Video](https://cdn.arstechnica.net/clip.mp4?_=1 "daybreak-video type=native ratio=1920/1040")'
    );
    expect(arsResult.contentMarkdown).not.toContain("ads.example.com");

    const kottkeRss = `
      <p>Two great embeds:</p>
      <iframe data-short="1" src="https://www.youtube.com/embed/fiAmFrRsh0k" title="YouTube video"></iframe>
      <iframe src="https://player.vimeo.com/video/1255372346" title="Vimeo video"></iframe>
      <lite-youtube videoid="J7-0pas72KI"></lite-youtube>
    `;
    const kottkeResult = htmlFragmentToMarkdown(kottkeRss, "https://kottke.org/26/12/test");
    expect(kottkeResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/shorts/fiAmFrRsh0k "daybreak-video aspect=portrait")'
    );
    expect(kottkeResult.contentMarkdown).toContain(
      '[Video](https://vimeo.com/1255372346 "daybreak-video")'
    );
    expect(kottkeResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=J7-0pas72KI "daybreak-video")'
    );

    const heroVideoHtml = `<!doctype html><html><body>
      <article>
        <header>
          <nav><a href="/">Home</a></nav>
          <h1>Santa departs Arctic village</h1>
          <div class="hero-media">
            <video src="demo.mp4?v=1" poster="/poster.jpg" controls></video>
          </div>
        </header>
        <div class="body">
          <p>Santa Claus set off from his Arctic village in Finland cheered on by crowds as elves and snowmen celebrated the annual departure.</p>
          <p>The ceremony featured music, dancing, real reindeer, and a global livestream watched by families around the world.</p>
        </div>
      </article>
    </body></html>`;

    const heroResult = extractArticleContent(heroVideoHtml, "https://example.com/news/santa");
    expect(heroResult.contentMarkdown).toContain(
      '[Video](https://example.com/news/demo.mp4?v=1 "daybreak-video type=native poster=https%3A%2F%2Fexample.com%2Fposter.jpg")'
    );

    const embedlyHtml = `
      <p>Medium embedded talk:</p>
      <iframe src="https://cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2FDthQWtf3oBM" title="Instant Emacs Demo"></iframe>
    `;
    const embedlyResult = htmlFragmentToMarkdown(embedlyHtml, "https://medium.com/@author/post");
    expect(embedlyResult.contentMarkdown).toContain(
      '[Instant Emacs Demo](https://www.youtube.com/watch?v=DthQWtf3oBM "daybreak-video")'
    );
  });

  it("extracts Kottke web div.post <lite-youtube>, Future PLC YouTube facades, and <video loop> cleanly", () => {
    const kottkeWebHtml = `<!doctype html><html><head><title>Ski Movie - kottke.org</title></head><body>
      <nav><a href="/">kottke.org</a></nav>
      <div class="post">
        <div class="post-meta">posted 3d ago by Jason Kottke</div>
        <p><a href="https://www.youtube.com/watch?v=KJVXCFgEXw8">Not a Chick Flick</a>. Great freeride ski film from Jackson Hole.</p>
        <div class="url-card">
          <div><lite-youtube videoid="KJVXCFgEXw8"></lite-youtube></div>
          <a href="https://www.youtube.com/watch?v=KJVXCFgEXw8" aria-hidden="true"><div class="url-card-content"><div class="url-card-title">Duplicate Card Title</div></div></a>
        </div>
        <div class="post-actions"><a href="#">Fave</a></div>
      </div>
      <div id="comments" class="comments-contain"><p>Long comment thread that should never replace the short post body.</p></div>
    </body></html>`;

    const kottkeExtracted = extractArticleContent(
      kottkeWebHtml,
      "https://kottke.org/26/12/0050209-not-a-chick-flick"
    );
    expect(kottkeExtracted.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=KJVXCFgEXw8 "daybreak-video")'
    );
    expect(kottkeExtracted.contentMarkdown).toContain("Great freeride ski film");
    expect(kottkeExtracted.contentMarkdown).not.toContain("Duplicate Card Title");
    expect(kottkeExtracted.contentMarkdown).not.toContain("Long comment thread");
    expect(kottkeExtracted.contentMarkdown).not.toContain("Fave");

    const futurePlcHtml = `<!doctype html><html><body><article>
      <h1>AWS and Formula 1</h1>
      <p>Formula 1 partnered with AWS across twenty-four races to bring real-time race strategy insights and telemetry visualizations to millions of fans worldwide.</p>
      <div class="youtube-video youtube-facade">
        <div class="watch-on-iframe-6G1g40eZUls" data-yt-video-token="6G1g40eZUls" title="How F1 built an AI-ready data foundation - YouTube"></div>
        <a href="https://youtu.be/6G1g40eZUls">Watch On</a>
      </div>
      <p>The telemetry pipeline processes over a million data points per second across every car on the grid during live broadcasts.</p>
      <video src="/videos/demo.mp4" poster="/images/poster.png" width="2560" height="1440" muted loop playsinline controls></video>
    </article></body></html>`;

    const futureResult = extractArticleContent(
      futurePlcHtml,
      "https://www.techradar.com/pro/f1-aws"
    );
    expect(futureResult.contentMarkdown).toContain(
      '[How F1 built an AI-ready data foundation](https://www.youtube.com/watch?v=6G1g40eZUls "daybreak-video")'
    );
    expect(futureResult.contentMarkdown).not.toContain("Watch On");
    expect(futureResult.contentMarkdown).toContain(
      '[Video](https://www.techradar.com/videos/demo.mp4 "daybreak-video type=native ratio=2560/1440 loop=1 poster=https%3A%2F%2Fwww.techradar.com%2Fimages%2Fposter.png")'
    );

    const genericFacadesHtml = `<!doctype html><html><body><article>
      <h1>Indie &amp; Substack Lazy Facades</h1>
      <p>Two common lazy YouTube wrappers used by WordPress performance plugins and Substack newsletters across modern blogs.</p>
      <div class="rll-youtube-player" data-id="W4LvgKvMwTY" data-alt="WP Rocket Demo"></div>
      <div class="youtube-wrap" data-attrs='{"videoId":"AiCSR-BFpL4","startTime":15}'></div>
      <p>Closing paragraph explaining why lazy facades improve page load speed without hiding embedded talks from readers.</p>
    </article></body></html>`;

    const facadesResult = extractArticleContent(
      genericFacadesHtml,
      "https://newsletter.example.com/p/lazy-facades"
    );
    expect(facadesResult.contentMarkdown).toContain(
      '[WP Rocket Demo](https://www.youtube.com/watch?v=W4LvgKvMwTY "daybreak-video")'
    );
    expect(facadesResult.contentMarkdown).toContain(
      '[Video](https://www.youtube.com/watch?v=AiCSR-BFpL4&t=15s "daybreak-video")'
    );
  });

  it("falls back to crosspost links at the top of an essay when a video widget paragraph has no direct link", () => {
    const crosspostHtml = `<!doctype html><html><body>
      <div id="postBody">
        <p><i>Crossposted from <a href="https://lab.example.org/essay">lab.example.org</a>.</i></p>
        <p>Long introduction explaining cellular mechanics and experimental setup across multiple microscopes and fluorescent dyes.</p>
        <p>Here is a video showing the simulation running in real time:</p>
        <div class="iframe-widget" data-iframe-widget-id="abc123"></div>
        <p>Discussion analyzing the quantitative measurements from the simulation and comparing them against prior literature.</p>
      </div>
    </body></html>`;

    const extracted = extractArticleContent(
      crosspostHtml,
      "https://www.lesswrong.com/posts/xyz/crossposted-sim",
      { preserveUnresolvedVideoWidgets: true }
    );
    expect(extracted.unresolvedVideoWidgets).toHaveLength(1);
    expect(extracted.unresolvedVideoWidgets![0].candidateUrls).toEqual([
      "https://lab.example.org/essay",
    ]);
  });

  it("resolves LessWrong unhydrated iframe-widget & srcdoc base64 videos via external source pages without touching non-video widgets", async () => {
    const lwHtml = `<!doctype html><html><body>
      <div hidden id="S:1">
        <div id="postBody">
          <div class="commentOnSelection">
            <h1>Monkey bar mitosis</h1>
            <p>Here is a video showing mitosis from prometaphase to anaphase with microtubules in purple and PRC1 in green.</p>
            <p><i>(Higher resolution video at <a href="https://reprogeneticsinstitute.org/articles/Monkey_bar_mitosis.html">https://reprogeneticsinstitute.org/articles/Monkey_bar_mitosis.html</a>.)</i></p>
            <div class="iframe-widget" data-iframe-widget-id="CLTKr8Tj77eBBMpcc"></div>
            <p><i>(Video S4 from Renda et al. 2022)</i></p>
            <p><i>(This widget may be best viewed on a wider screen at <a href="https://reprogeneticsinstitute.org/articles/Monkey_bar_mitosis.html">reprogeneticsinstitute.org</a>.)</i></p>
            <div class="iframe-widget" data-iframe-widget-id="nonVideoCanvasWidget"></div>
            <p>Additional biology explanation discussing chromosome congression, kinetochores, and spindle mechanics in eukaryotic cells.</p>
          </div>
        </div>
      </div>
    </body></html>`;

    const extracted = extractArticleContent(
      lwHtml,
      "https://www.lesswrong.com/posts/RTsH4TaGLTCissi9g/monkey-bar-mitosis",
      { preserveUnresolvedVideoWidgets: true }
    );
    // Only the video widget is collected, NOT the non-video interactive canvas widget
    expect(extracted.unresolvedVideoWidgets).toHaveLength(1);
    expect(extracted.unresolvedVideoWidgets![0].candidateUrls).toEqual([
      "https://reprogeneticsinstitute.org/articles/Monkey_bar_mitosis.html",
    ]);

    const resolved = await resolveExternalVideoWidgets(
      extracted.contentMarkdown,
      extracted.unresolvedVideoWidgets,
      {
        httpFetch: async () => ({
          httpStatus: 200,
          contentType: "text/html",
          html: `<!doctype html><html><body>
            <video src="/videos/renda2022-video-s4-prc1.mp4" poster="/videos/renda2022-video-s4-prc1.jpg" loop controls></video>
          </body></html>`,
        }),
        probeMp4Fps: async () => 16,
      }
    );

    expect(resolved).toContain(
      '[Video](https://reprogeneticsinstitute.org/videos/renda2022-video-s4-prc1.mp4 "daybreak-video type=native loop=1 fps=16 poster=https%3A%2F%2Freprogeneticsinstitute.org%2Fvideos%2Frenda2022-video-s4-prc1.jpg")'
    );
    expect(resolved).not.toContain("DAYBREAKUNRESOLVEDVIDEO");

    // Verify minimal synthetic MP4 moov box FPS parsing (timescale=16384, sample_delta=1024 => 16 fps)
    const box = (type: string, payload: Buffer): Buffer => {
      const header = Buffer.alloc(8);
      header.writeUInt32BE(8 + payload.length, 0);
      header.write(type, 4, 4, "ascii");
      return Buffer.concat([header, payload]);
    };
    const mdhdPayload = Buffer.alloc(24);
    mdhdPayload.writeUInt32BE(16384, 12); // timescale
    const hdlrPayload = Buffer.alloc(16);
    hdlrPayload.write("vide", 8, 4, "ascii");
    const sttsPayload = Buffer.alloc(16);
    sttsPayload.writeUInt32BE(1, 4); // entryCount
    sttsPayload.writeUInt32BE(59, 8); // sampleCount
    sttsPayload.writeUInt32BE(1024, 12); // sampleDelta
    const moov = box(
      "moov",
      box(
        "trak",
        box(
          "mdia",
          Buffer.concat([
            box("mdhd", mdhdPayload),
            box("hdlr", hdlrPayload),
            box("minf", box("stbl", box("stts", sttsPayload))),
          ])
        )
      )
    );
    expect(parseMp4FpsFromBuffer(moov)).toBe(16);
  });

  it("preserves rowspan columns in HTML tables, decodes LaTeX MathJax aria-labels to clean sup/Unicode, and keeps LessWrong #postContent headings matching the post title", () => {
    const html = `<!doctype html><html><head><title>Monkey bar mitosis — LessWrong</title></head><body>
      <h1 class="PostsPageTitle-root">Monkey bar mitosis</h1>
      <div id="postContent">
        <h1>A bag of molecule soup</h1>
        <p>Opening biology section explaining how cells organize chromosomes cleanly across mitosis.</p>
        <h1>Monkey bar mitosis</h1>
        <p>Section five intentionally shares the essay title and must never be stripped.</p>
        <table>
          <tr><th>Phase</th><th>Subphase</th><th>Details</th></tr>
          <tr><td rowspan="2">interphase</td><td>gap 1</td><td>normal growth</td></tr>
          <tr><td>gap 2</td><td>more <span class="math-tex"><style>mjx-container{line-height:0}</style><mjx-container aria-label="\\mathrm{Mg^{2+}}"></mjx-container></span> ions<sup><a href="#fn1">[1]</a></sup></td></tr>
        </table>
      </div>
    </body></html>`;

    const extracted = extractArticleContent(
      html,
      "https://www.lesswrong.com/posts/RTsH4TaGLTCissi9g/monkey-bar-mitosis"
    );

    expect(extracted.contentMarkdown).toContain("# A bag of molecule soup");
    expect(extracted.contentMarkdown).toContain("# Monkey bar mitosis");
    expect(extracted.contentMarkdown).toContain("| interphase | gap 1 | normal growth |");
    expect(extracted.contentMarkdown).toContain("| interphase | gap 2 | more Mg<sup>2+</sup> ions<sup>");
    expect(extracted.contentMarkdown).toContain("(#fn1)");
    expect(extracted.contentMarkdown).not.toContain("\\mathrm");
    expect(extracted.contentMarkdown).not.toContain("line-height:0");
  });
});
