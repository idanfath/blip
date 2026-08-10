import type { SqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import { defaultNewsCacheTtlMs } from "./config.ts";
import type {
  NewsArticle,
  NewsHeadlinesOperationResult,
  NewsHeadlinesRequest,
  NewsHeadlinesResult,
  NewsProvider,
  NewsResult,
  NewsSearchOperationResult,
  NewsSearchRequest,
  NewsSearchResult,
  ProviderNewsHeadlinesRequest,
  ProviderNewsSearchRequest,
} from "./types.ts";
import { newsProviders } from "./types.ts";
import {
  validateNewsHeadlinesRequest,
  validateNewsSearchRequest,
} from "./validation.ts";

type NewsCapability = {
  readonly config: { readonly apiKey?: string };
  search(request: ProviderNewsSearchRequest): Promise<NewsSearchResult>;
  headlines(
    request: ProviderNewsHeadlinesRequest,
  ): Promise<NewsHeadlinesResult>;
};

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

type ResultCache = Pick<SqliteCache, "get" | "set">;

type NewsServiceOptions = {
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const NEWS_SEARCH_CACHE_NAMESPACE = "news-search:v1";
const NEWS_HEADLINES_CACHE_NAMESPACE = "news-headlines:v1";

export class NewsService {
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;
  constructor(
    readonly gnews: NewsCapability,
    readonly currents: NewsCapability,
    readonly newsdata: NewsCapability,
    readonly defaultProvider?: NewsProvider,
    private readonly outputWriter: OutputWriter = writeOutputFile,
    readonly defaultLanguage?: string,
    readonly defaultCountry?: string,
    options: NewsServiceOptions = {},
  ) {
    this.cache = options.cache;
    this.cacheTtlMs = options.cacheTtlMs ?? defaultNewsCacheTtlMs;

    if (!Number.isSafeInteger(this.cacheTtlMs) || this.cacheTtlMs < 1) {
      throw new TypeError("news cache TTL must be a positive integer");
    }
  }

  async search(request: NewsSearchRequest): Promise<NewsSearchOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectNewsProvider(
      request.provider,
      this.defaultProvider,
      this.configuredProviders(),
    );
    const providerRequest = {
      query: request.query,
      maxResults: request.maxResults,
      language: request.language ?? this.defaultLanguage,
      country: request.country ?? this.defaultCountry,
      from: request.from,
      to: request.to,
      searchFields: request.searchFields,
      sortBy: request.sortBy,
      signal: request.signal,
    };
    const validated = validateNewsSearchRequest(providerRequest);
    const key = JSON.stringify([
      provider,
      validated.query,
      validated.maxResults,
      validated.language ?? null,
      validated.country ?? null,
      validated.from ?? null,
      validated.to ?? null,
      validated.searchFields ?? null,
      validated.sortBy ?? null,
    ]);
    const result = await this.readThroughCache(
      NEWS_SEARCH_CACHE_NAMESPACE,
      key,
      request.fresh,
      async () =>
        deduplicateNewsResult(
          await this.capability(provider).search(providerRequest),
        ),
    );

    return await this.finish(result, outputPath, request.overwrite === true);
  }

  async headlines(
    request: NewsHeadlinesRequest = {},
  ): Promise<NewsHeadlinesOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectNewsProvider(
      request.provider,
      this.defaultProvider,
      this.configuredProviders(),
    );
    const providerRequest = {
      category: request.category,
      query: request.query,
      maxResults: request.maxResults,
      language: request.language ?? this.defaultLanguage,
      country: request.country ?? this.defaultCountry,
      signal: request.signal,
    };
    const validated = validateNewsHeadlinesRequest(providerRequest);
    const key = JSON.stringify([
      provider,
      validated.category,
      validated.query ?? null,
      validated.maxResults,
      validated.language ?? null,
      validated.country ?? null,
    ]);
    const result = await this.readThroughCache(
      NEWS_HEADLINES_CACHE_NAMESPACE,
      key,
      request.fresh,
      async () =>
        deduplicateNewsResult(
          await this.capability(provider).headlines(providerRequest),
        ),
    );

    return await this.finish(result, outputPath, request.overwrite === true);
  }

  private async readThroughCache<T extends NewsResult>(
    namespace: string,
    key: string,
    fresh: boolean | undefined,
    load: () => Promise<T>,
  ): Promise<T> {
    if (!fresh) {
      const cached = this.cache?.get<T>(namespace, key);

      if (cached !== undefined) {
        return cached;
      }
    }

    const result = await load();
    this.cache?.set(namespace, key, result, this.cacheTtlMs);
    return result;
  }

  private capability(provider: NewsProvider): NewsCapability {
    switch (provider) {
      case "gnews":
        return this.gnews;
      case "currents":
        return this.currents;
      case "newsdata":
        return this.newsdata;
    }
  }

  private configuredProviders(): Record<NewsProvider, boolean> {
    return {
      gnews: Boolean(this.gnews.config.apiKey?.trim()),
      currents: Boolean(this.currents.config.apiKey?.trim()),
      newsdata: Boolean(this.newsdata.config.apiKey?.trim()),
    };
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
  configured: Readonly<Record<NewsProvider, boolean>>,
): NewsProvider {
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!configured[selected]) {
      throw new Error(`news provider is not configured: ${selected}`);
    }

    return selected;
  }

  const available = newsProviders.filter((provider) => configured[provider]);

  if (available.length === 1) {
    return available[0] as NewsProvider;
  }

  if (available.length === 0) {
    throw new Error("no news providers are configured");
  }

  throw new Error(
    "multiple news providers are configured; set BLIP_NEWS_PROVIDER or select one explicitly",
  );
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
