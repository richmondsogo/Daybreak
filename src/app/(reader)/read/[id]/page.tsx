import type * as React from "react";
import { cache, Suspense } from "react";
import { preload } from "react-dom";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { getDb } from "@/db/instance";
import { getArticleForReader } from "@/db/articles";
import { getCachedArticle, setCachedArticle } from "@/db/articleCache";
import { isKottkeArticleUrl } from "@/ingest/kottkeComments";
import { KottkeComments } from "@/components/kottke-comments";
import { NewsletterSignupCard } from "@/components/newsletter-signup-card";
import { NotFoundIllustration } from "@/components/not-found-illustration";
import { formatDigestPreviewDate } from "@/lib/newsletter";
import {
  ArticleTitle,
  ArticleSubtitle,
  ArticleHeading1,
  ArticleHeading2,
  ArticleHeading3,
  ArticleHeading4,
  ArticleBody,
  ArticleBlockquote,
  Meta,
  SectionLabel,
  UiLabel,
} from "@/components/ui/typography";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "@/lib/remarkSubSup";
import { remarkInlineMath } from "@/lib/remarkInlineMath";
import { remarkFootnoteAnchors } from "@/lib/remarkFootnoteAnchors";
import { remarkVideoEmbeds } from "@/lib/remarkVideoEmbeds";
import { ArticleImage } from "@/components/article-image";
import { ArticleTable } from "@/components/article-table";
import { ArticleVideo, type ArticleVideoProps } from "@/components/article-video";
import { computeTableColumnLayout } from "@/lib/tableLayout";
import { cleanArticleMarkdown } from "@/lib/cleanArticleMarkdown";
import { extractArticleImageUrls } from "@/lib/extractLeadImage";
import { getDisplaySubtitle } from "@/lib/getDisplaySubtitle";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/brand";
import { buildArticleMetaDescription } from "@/lib/metadata";
import { articlePath, parseArticleId } from "@/lib/routes";
import { MarkReadOnView } from "./mark-read-on-view";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return [];
}

const getArticleForRequest = cache(async (id: number) => {
  const cached = getCachedArticle(id);
  if (cached) {
    return cached;
  }
  const db = getDb();
  const article = await getArticleForReader(db, id);
  if (article) {
    setCachedArticle(id, article);
  }
  return article;
});

const MARKDOWN_REMARK_PLUGINS: NonNullable<
  React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"]
> = [
  [remarkGfm, { singleTilde: false }],
  remarkSubSup,
  remarkInlineMath,
  remarkFootnoteAnchors,
  remarkVideoEmbeds,
];

const ARTICLE_COLOPHON = `${"┼──".repeat(48)}┼`;

type DaybreakMarkdownComponents = Components & {
  "daybreak-video": React.ComponentType<ArticleVideoProps>;
};

const MARKDOWN_COMPONENTS: DaybreakMarkdownComponents = {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h1: ({ node, ...props }) => <ArticleHeading1 {...props} />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h2: ({ node, ...props }) => <ArticleHeading2 {...props} />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h3: ({ node, ...props }) => <ArticleHeading3 {...props} />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h4: ({ node, ...props }) => <ArticleHeading4 {...props} />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h5: ({ node, ...props }) => (
    <ArticleHeading4 as="h5" className="text-muted-foreground" {...props} />
  ),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  h6: ({ node, ...props }) => (
    <ArticleHeading4 as="h6" className="text-muted-foreground" {...props} />
  ),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  blockquote: ({ node, ...props }) => <ArticleBlockquote {...props} />,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  img: ({ node, src, ...props }) => (
    <ArticleImage src={typeof src === "string" ? src : undefined} {...props} />
  ),
  table: ({ node, ...props }) => (
    <ArticleTable layout={computeTableColumnLayout(node)} {...props} />
  ),
  "daybreak-video": (props) => <ArticleVideo {...props} />,
};

function ArticleNotFound() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div className="max-w-md">
        <NotFoundIllustration className="mx-auto mb-6 max-w-[260px]" />
        <SectionLabel as="h2" className="block mb-2.5 text-foreground">
          No such article.
        </SectionLabel>
        <Meta as="p">
          This one either got purged or never made it to press.
        </Meta>
      </div>
    </div>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const resolvedParams = await params;
  const id = parseArticleId(resolvedParams.id);
  if (id === null) {
    return {
      title: "Article not found",
      description: APP_DESCRIPTION,
      robots: { index: false, follow: false },
    };
  }
  const article = await getArticleForRequest(id);
  if (!article) {
    return {
      title: "Article not found",
      description: APP_DESCRIPTION,
      robots: { index: false, follow: false },
    };
  }

  const title = article.title?.trim() || "Untitled";
  const description = buildArticleMetaDescription(article);
  const url = articlePath(article.id);
  const author = article.authorName?.trim();

  return {
    title,
    description,
    openGraph: {
      type: "article",
      siteName: APP_NAME,
      locale: "en_US",
      url,
      title,
      description,
      ...(author ? { authors: [author] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const id = parseArticleId(resolvedParams.id);

  if (id === null) {
    return <ArticleNotFound />;
  }

  const article = await getArticleForRequest(id);

  if (!article) {
    return <ArticleNotFound />;
  }

  const displaySubtitle = getDisplaySubtitle(article);
  const cleanedMarkdown = cleanArticleMarkdown(article.contentMarkdown, article.title);
  const leadImages = extractArticleImageUrls(cleanedMarkdown, 2);

  // Emit <link rel="preload" as="image"> in the SSR/RSC head so hero photos download immediately.
  for (let i = 0; i < leadImages.length; i++) {
    preload(leadImages[i], {
      as: "image",
      fetchPriority: i === 0 ? "high" : "auto",
    });
  }

  let imageRenderIndex = 0;
  const markdownComponents: DaybreakMarkdownComponents = {
    ...MARKDOWN_COMPONENTS,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    img: ({ node, src, ...props }) => {
      const idx = imageRenderIndex++;
      return (
        <ArticleImage
          src={typeof src === "string" ? src : undefined}
          priority={idx === 0}
          eager={idx === 1}
          {...props}
        />
      );
    },
  };

  return (
    <article
      key={article.id}
      className="article-enter mx-auto w-full min-w-0 max-w-[720px] overflow-x-clip px-6 pt-[calc(3rem+env(safe-area-inset-top,0px))] pb-[calc(3rem+env(safe-area-inset-bottom,0px))]"
    >
      <MarkReadOnView id={article.id} />
      <div className="mb-8 md:hidden">
        <Link
          href="/"
          className="group inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
        >
          <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" />
          <UiLabel>Back</UiLabel>
        </Link>
      </div>

      <header className="mb-12 space-y-4 break-words">
        <ArticleTitle>{article.title ?? "Untitled"}</ArticleTitle>
        {displaySubtitle ? (
          <ArticleSubtitle>{displaySubtitle}</ArticleSubtitle>
        ) : null}
        <Meta as="div" className="flex items-center gap-1.5">
          <span>
            {article.authorName}
            {article.publicationName && ` in ${article.publicationName}`}
            {article.readingTimeMinutes != null && ` · ${article.readingTimeMinutes} min read`}
          </span>
          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
            title="Open original article"
            aria-label="Open original article"
          >
            <ArrowUpRight className="h-3.5 w-3.5 icon-nudge-up-right" />
          </a>
        </Meta>
      </header>

      <ArticleBody
        as="div"
        className="article-prose text-foreground [overflow-wrap:anywhere]
                   [&_ul]:list-disc [&_ul]:pl-6 [&_ul_li]:my-2 [&_ul]:my-6
                   [&_ol]:list-decimal [&_ol]:pl-6 [&_ol_li]:my-2 [&_ol]:my-6
                   [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-muted-foreground [&_a]:break-words
                   [&_code]:font-mono [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-sm [&_code]:break-words
                   [&_pre]:bg-muted [&_pre]:p-4 [&_pre]:rounded-md [&_pre]:overflow-x-auto [&_pre]:overscroll-x-contain [&_pre]:my-6
                   [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:break-normal
                   [&_img]:max-w-full"
      >
        <ReactMarkdown
          remarkPlugins={MARKDOWN_REMARK_PLUGINS}
          components={markdownComponents}
        >
          {cleanedMarkdown}
        </ReactMarkdown>
      </ArticleBody>

      <Meta
        as="p"
        aria-hidden="true"
        className="mt-12 w-full overflow-hidden whitespace-nowrap select-none text-muted-foreground/60"
      >
        {ARTICLE_COLOPHON}
      </Meta>

      {isKottkeArticleUrl(article.url) ? (
        <Suspense fallback={null}>
          <KottkeComments url={article.url} />
        </Suspense>
      ) : null}

      <NewsletterSignupCard
        previewDate={formatDigestPreviewDate()}
        className="mt-10"
      />
    </article>
  );
}
