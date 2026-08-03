import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type { GNewsProvider } from "./providers/gnews.ts";
import type {
  NewsArticle,
  NewsHeadlinesOperationResult,
  NewsHeadlinesRequest,
  NewsProvider,
  NewsResult,
  NewsSearchOperationResult,
  NewsSearchRequest,
} from "./types.ts";

type GNewsCapability = Pick<GNewsProvider, "config" | "search" | "headlines">;
type NewsSearchCapability = Pick<GNewsCapability, "search">;
type NewsHeadlinesCapability = Pick<GNewsCapability, "headlines">;
type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

export class NewsService {
  constructor(
    readonly gnews: GNewsCapability,
    readonly defaultProvider?: NewsProvider,
    private readonly outputWriter: OutputWriter = writeOutputFile,
  ) {}

  async search(request: NewsSearchRequest): Promise<NewsSearchOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectNewsProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.gnews.config.apiKey?.trim()),
    );
    const result = await this.searchCapability(provider).search({
      query: request.query,
      maxResults: request.maxResults,
      language: request.language,
      country: request.country,
      sortBy: request.sortBy,
      signal: request.signal,
    });

    return await this.finish(
      deduplicateNewsResult(result),
      outputPath,
      request.overwrite === true,
    );
  }

  async headlines(
    request: NewsHeadlinesRequest = {},
  ): Promise<NewsHeadlinesOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectNewsProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.gnews.config.apiKey?.trim()),
    );
    const result = await this.headlinesCapability(provider).headlines({
      category: request.category,
      query: request.query,
      maxResults: request.maxResults,
      language: request.language,
      country: request.country,
      signal: request.signal,
    });

    return await this.finish(
      deduplicateNewsResult(result),
      outputPath,
      request.overwrite === true,
    );
  }

  private searchCapability(provider: NewsProvider): NewsSearchCapability {
    switch (provider) {
      case "gnews":
        return this.gnews;
      default:
        return unsupportedNewsProvider(provider);
    }
  }

  private headlinesCapability(provider: NewsProvider): NewsHeadlinesCapability {
    switch (provider) {
      case "gnews":
        return this.gnews;
      default:
        return unsupportedNewsProvider(provider);
    }
  }

  private async finish<T extends NewsResult>(
    result: T,
    outputPath: string | undefined,
    overwrite: boolean,
  ): Promise<T & { outputPath?: string }> {
    if (outputPath === undefined) {
      return result;
    }

    try {
      await this.outputWriter(
        outputPath,
        `${JSON.stringify(result, null, 2)}\n`,
        { overwrite },
      );
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`news output file already exists: ${outputPath}`);
      }

      throw error;
    }

    return { ...result, outputPath };
  }
}

function deduplicateNewsResult<T extends NewsResult>(result: T): T {
  const articles = deduplicateNewsArticles(result.articles);

  if (
    articles.length === result.articles.length &&
    articles.every(
      (article, index) => article.position === result.articles[index]?.position,
    )
  ) {
    return result;
  }

  return { ...result, articles } as T;
}

function deduplicateNewsArticles(
  articles: readonly NewsArticle[],
): NewsArticle[] {
  const seenUrls = new Set<string>();
  const seenStories = new Set<string>();
  const unique: NewsArticle[] = [];

  for (const article of articles) {
    const urlKey = normalizeArticleUrl(article.url);
    const storyKey = createStoryKey(article);

    if (seenUrls.has(urlKey) || seenStories.has(storyKey)) {
      continue;
    }

    seenUrls.add(urlKey);
    seenStories.add(storyKey);
    unique.push({ ...article, position: unique.length + 1 });
  }

  return unique;
}

function normalizeArticleUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString();
  } catch {
    return value.trim();
  }
}

function createStoryKey(article: NewsArticle): string {
  const source = article.source.url
    ? `host:${readHostname(article.source.url)}`
    : article.source.id
      ? `id:${normalizeText(article.source.id)}`
      : `name:${normalizeText(article.source.name)}`;
  const publishedAt = normalizePublishedAt(article.publishedAt);

  return [normalizeText(article.title), source, publishedAt].join("|");
}

function readHostname(value: string): string {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return normalizeText(value);
  }
}

function normalizePublishedAt(value: string | undefined): string {
  if (!value) {
    return "";
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp)
    ? normalizeText(value)
    : new Date(timestamp).toISOString();
}

function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[\p{P}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function selectNewsProvider(
  requested: NewsProvider | undefined,
  defaultProvider: NewsProvider | undefined,
  gnewsConfigured: boolean,
): NewsProvider {
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (selected === "gnews" && !gnewsConfigured) {
      throw new Error("news provider is not configured: gnews");
    }

    return selected;
  }

  if (gnewsConfigured) {
    return "gnews";
  }

  throw new Error("no news providers are configured");
}

function unsupportedNewsProvider(provider: never): never {
  throw new Error(`unsupported news provider: ${String(provider)}`);
}

function validateOptionalOutputPath(value: string | undefined) {
  if (value === undefined) {
    return undefined;
  }

  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("news output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== ".json") {
    throw new TypeError("news output path must use the .json extension");
  }

  return resolve(outputPath);
}
