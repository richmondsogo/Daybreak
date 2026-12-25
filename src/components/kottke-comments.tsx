import type * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "@/lib/remarkSubSup";
import { remarkInlineMath } from "@/lib/remarkInlineMath";
import { ArticleImage } from "@/components/article-image";
import { ArticleTable } from "@/components/article-table";
import { computeTableColumnLayout } from "@/lib/tableLayout";
import { Meta, SectionLabel, UiLabel } from "@/components/ui/typography";
import { fetchKottkeComments, type KottkeComment } from "@/ingest/kottkeComments";

const COMMENT_REMARK_PLUGINS: NonNullable<
  React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"]
> = [[remarkGfm, { singleTilde: false }], remarkSubSup, remarkInlineMath];

const COMMENT_MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
      {children}
    </a>
  ),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  img: ({ node, src, ...props }) => (
    <ArticleImage src={typeof src === "string" ? src : undefined} {...props} />
  ),
  table: ({ node, ...props }) => (
    <ArticleTable layout={computeTableColumnLayout(node)} {...props} />
  ),
};

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatCommentDate(publishedAt?: string): string | null {
  if (!publishedAt) return null;
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return null;
  return DATE_FORMATTER.format(date);
}

interface CommentThread {
  root: KottkeComment;
  replies: KottkeComment[];
}

function groupCommentThreads(comments: KottkeComment[]): CommentThread[] {
  const threads: CommentThread[] = [];
  for (const comment of comments) {
    if (comment.isReply && threads.length > 0) {
      threads[threads.length - 1].replies.push(comment);
    } else {
      threads.push({ root: comment, replies: [] });
    }
  }
  return threads;
}

function CommentItem({ comment }: { comment: KottkeComment }) {
  const formattedDate = formatCommentDate(comment.publishedAt);

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <UiLabel className="text-foreground">{comment.author}</UiLabel>
        {comment.via ? (
          comment.viaUrl ? (
            <Meta as="span">
              <a
                href={comment.viaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
              >
                {comment.via}
              </a>
            </Meta>
          ) : (
            <Meta>{comment.via}</Meta>
          )
        ) : null}
        {formattedDate ? (
          <Meta className="text-muted-foreground/75">{formattedDate}</Meta>
        ) : null}
      </div>

      <div className="comment-prose mt-1.5">
        <ReactMarkdown
          remarkPlugins={COMMENT_REMARK_PLUGINS}
          components={COMMENT_MARKDOWN_COMPONENTS}
        >
          {comment.bodyMarkdown}
        </ReactMarkdown>
      </div>
    </div>
  );
}

export async function KottkeComments({ url }: { url: string }) {
  const comments = await fetchKottkeComments(url);
  if (comments.length === 0) {
    return null;
  }

  const threads = groupCommentThreads(comments);

  return (
    <section aria-label="Comments" className="mt-12 border-t border-border pt-8">
      <SectionLabel as="h2" className="text-foreground">
        Comments ({comments.length})
      </SectionLabel>

      <div className="mt-6 space-y-6">
        {threads.map((thread) => (
          <div
            key={thread.root.id}
            className="border-t border-border/50 pt-6 first:border-t-0 first:pt-0"
          >
            <CommentItem comment={thread.root} />

            {thread.replies.length > 0 ? (
              <div className="mt-4 ml-4 space-y-4 border-l border-border/60 pl-4">
                {thread.replies.map((reply) => (
                  <CommentItem key={reply.id} comment={reply} />
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
