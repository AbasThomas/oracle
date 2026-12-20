import type { ZodType } from "zod";

export interface GenerateStructuredOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  /** Development fixture returned verbatim by the mock provider. */
  fixture?: unknown;
}

export interface AIProvider {
  readonly name: string;
  generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerateStructuredOptions
  ): Promise<T>;
}

export interface SearchResultItem {
  title: string;
  url: string;
  publisher?: string;
  publishedAt?: string;
  excerpt?: string;
  sourceType?: string;
}

export interface SearchProvider {
  readonly name: string;
  search(query: string, maxResults?: number): Promise<SearchResultItem[]>;
}
