import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "./remarkSubSup";
import { remarkVideoEmbeds } from "./remarkVideoEmbeds";
import { ArticleVideo, type ArticleVideoProps } from "../components/article-video";

type TestComponents = Components & {
  "daybreak-video": React.ComponentType<ArticleVideoProps>;
};

const TEST_COMPONENTS: TestComponents = {
  "daybreak-video": (props) => <ArticleVideo {...props} />,
};

function renderMd(markdown: string): string {
  return renderToStaticMarkup(
    <ReactMarkdown
      remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkSubSup, remarkVideoEmbeds]}
      components={TEST_COMPONENTS}
    >
      {markdown}
    </ReactMarkdown>
  );
}

describe("remarkVideoEmbeds", () => {
  it("renders Daybreak video links as top-level <figure> players without wrapping inside <p>", () => {
    const html = renderMd(
      `Intro paragraph.\n\n[The Science of El Niño](https://www.youtube.com/watch?v=WPA-KpldDVc "daybreak-video")\n\nOutro paragraph.`
    );

    expect(html).toContain("<figure");
    expect(html).not.toContain("<p><figure");
    expect(html).toContain(
      'src="https://www.youtube-nocookie.com/embed/WPA-KpldDVc?rel=0&amp;playsinline=1"'
    );
    expect(html).toContain("The Science of El Niño");
    expect(html).toContain("<p>Intro paragraph.</p>");
    expect(html).toContain("<p>Outro paragraph.</p>");
  });

  it("renders portrait YouTube Shorts with vertical aspect framing", () => {
    const html = renderMd(
      `[Video](https://www.youtube.com/shorts/fiAmFrRsh0k "daybreak-video aspect=portrait")`
    );

    expect(html).toContain("max-w-sm");
    expect(html).toContain("aspect-[9/16]");
    expect(html).toContain("youtube-nocookie.com/embed/fiAmFrRsh0k");
    expect(html).not.toContain("<figcaption");
  });

  it("renders native HTML5 videos with poster, loop, fps, and custom Daybreak controls", () => {
    const html = renderMd(
      `[Video](https://video.euronews.com/mp4/clip.mp4 "daybreak-video type=native ratio=1920/1040 loop=1 fps=16 poster=https%3A%2F%2Fimages.euronews.com%2Fposter.jpg")`
    );

    expect(html).toContain("<video");
    expect(html).toContain('src="https://video.euronews.com/mp4/clip.mp4"');
    expect(html).toContain('poster="https://images.euronews.com/poster.jpg"');
    expect(html).toContain("loop");
    expect(html).toContain("aspect-ratio:1920/1040");
    expect(html).toContain("Frame ›");
    expect(html).toContain("Speed");
    expect(html).not.toContain("font-mono");
  });

  it("promotes standalone bare video URLs and Watch On placeholders while keeping inline prose video links as normal anchors", () => {
    const bare = renderMd("https://www.youtube.com/watch?v=J7-0pas72KI");
    expect(bare).toContain("<iframe");
    expect(bare).toContain("youtube-nocookie.com/embed/J7-0pas72KI");

    const watchOn = renderMd("[Watch On](https://youtu.be/6G1g40eZUls)");
    expect(watchOn).toContain("<iframe");
    expect(watchOn).toContain("youtube-nocookie.com/embed/6G1g40eZUls");

    const inline = renderMd(
      "Watch [this great video](https://www.youtube.com/watch?v=J7-0pas72KI) for details."
    );
    expect(inline).not.toContain("<iframe");
    expect(inline).toContain('<a href="https://www.youtube.com/watch?v=J7-0pas72KI">this great video</a>');

    const soleTitledLink = renderMd(
      "[A supercut of movie & TV whispers](https://www.youtube.com/watch?v=J7-0pas72KI):"
    );
    expect(soleTitledLink).not.toContain("<iframe");
  });

  it("never renders raw HTML iframes or untrusted domains", () => {
    const html = renderMd(
      `<iframe src="https://evil.example.com/pwn"></iframe>\n\n[Video](https://evil.example.com/embed/1 "daybreak-video")`
    );
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("evil.example.com/pwn\"");
  });
});
