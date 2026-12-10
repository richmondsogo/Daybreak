import { z } from "zod";

export const sourceContentModeSchema = z.enum(["inline", "fetch"]);
export type SourceContentMode = z.infer<typeof sourceContentModeSchema>;

export const sourceCandidateSchema = z.object({
  url: z.string().url(),
  title: z.string().min(1),
  sourceName: z.string().min(1),
  authorName: z.string().optional(),
  publishedDate: z.string().optional(),
  snippet: z.string().optional(),
  inlineHtml: z.string().optional(),
  contentMode: sourceContentModeSchema,
});

export type SourceCandidate = z.infer<typeof sourceCandidateSchema>;

export type SourceKind = "feed" | "brutalist" | "lite-cnn";

export interface SourceDefinition {
  id: string;
  name: string;
  url: string;
  kind: SourceKind;
  contentMode: SourceContentMode;
  maxItems: number;
}

export interface PerSourceResult {
  sourceId: string;
  sourceName: string;
  candidatesFound: number;
  skippedExisting: number;
  articlesUpserted: number;
  articlesSkippedQuality: number;
  articlesFailed: number;
  sampleTitles: string[];
  error?: string;
}

export interface SourceRunSummary {
  status: "success" | "partial" | "failed";
  sourcesAttempted: number;
  sourcesFailed: number;
  candidatesFound: number;
  skippedExisting: number;
  articlesUpserted: number;
  articlesSkippedQuality: number;
  articlesFailed: number;
  perSource: PerSourceResult[];
  errorSummary: Array<{ context: string; message: string }> | null;
}
