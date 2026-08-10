import type { SqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import {
  defaultCrawlLimit,
  defaultFetchCacheTtlMs,
  defaultMapLimit,
} from "./config.ts";
import type { ExaFetchProvider } from "./providers/exa.ts";
import type { TavilyFetchProvider } from "./providers/tavily.ts";
import {
  fetchOutputFormats,
  type CrawlOperationResult,
  type CrawlRequest,
  type CrawlResult,
  type FetchOperationResult,
  type FetchOutputFormat,
  type FetchPage,
  type FetchProvider,
  type FetchRequest,
  type FetchResult,
  type MapOperationResult,
  type MapRequest,
  type MapResult,
} from "./types.ts";
import {
  validateCrawlRequest,
  validateFetchRequest,
  validateMapRequest,
  validateMaxCharacters,
} from "./validation.ts";

type FetchCapability = {
  fetch: (request: FetchRequest) => Promise<FetchResult>;
  crawl: (request: CrawlRequest & { limit: number }) => Promise<CrawlResult>;
};

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

type ResultCache = Pick<SqliteCache, "get" | "set">;

type FetchServiceOptions = {
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const FETCH_CACHE_NAMESPACE = "fetch:v1";
const CRAWL_CACHE_NAMESPACE = "crawl:v1";
const MAP_CACHE_NAMESPACE = "map:v1";

export class FetchService {
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;

  constructor(
    readonly exa: Pick<ExaFetchProvider, "config" | "fetch" | "crawl">,
    readonly tavily: Pick<
      TavilyFetchProvider,
      "config" | "fetch" | "crawl" | "map"
    >,
    readonly defaultProvider?: FetchProvider,
    private readonly outputWriter: OutputWriter = writeOutputFile,
    options: FetchServiceOptions = {},
  ) {
    this.cache = options.cache;
    this.cacheTtlMs = options.cacheTtlMs ?? defaultFetchCacheTtlMs;

    if (!Number.isSafeInteger(this.cacheTtlMs) || this.cacheTtlMs < 1) {
      throw new TypeError("fetch cache TTL must be a positive integer");
    }
  }

  async fetch(request: FetchRequest): Promise<FetchOperationResult> {
    const outputFormat = validateOutputFormat(request.outputFormat);
    const outputPath = validateOutputPath(
      request.outputPath,
      outputFormat,
      "fetch",
    );
    const maxCharacters = validateMaxCharacters(request.maxCharacters);
    const provider = this.selectProvider(request.provider);
    const validated = validateFetchRequest({
      url: request.url,
      signal: request.signal,
    });
    const fullResult = await this.readThroughCache(
      FETCH_CACHE_NAMESPACE,
      createCacheKey(provider, validated.url),
      request.fresh,
      () => this.capability(provider).fetch(validated),
    );
    const result = truncateFetchResult(fullResult, maxCharacters);

    if (outputPath === undefined) {
      return result;
    }

    await this.writeResult(
      "fetch",
      outputPath,
      serializeFetchResult(result, outputFormat),
      request.overwrite,
    );

    return { ...result, outputPath };
  }

  async crawl(request: CrawlRequest): Promise<CrawlOperationResult> {
    const outputFormat = validateOutputFormat(request.outputFormat);
    const outputPath = validateOutputPath(
      request.outputPath,
      outputFormat,
      "crawl",
    );
    const maxCharacters = validateMaxCharacters(request.maxCharacters);
    const provider = this.selectProvider(request.provider);

    if (provider !== "exa" && request.targets !== undefined) {
      throw new TypeError("crawl targets require Exa");
    }

    const validated = validateCrawlRequest({
      url: request.url,
      limit: request.limit ?? defaultCrawlLimit,
      targets: request.targets,
      signal: request.signal,
    });
    const fullResult = await this.readThroughCache(
      CRAWL_CACHE_NAMESPACE,
      createCacheKey(
        provider,
        validated.url,
        validated.limit,
        validated.targets ?? [],
      ),
      request.fresh,
      () => this.capability(provider).crawl(validated),
    );
    const result = truncateCrawlResult(fullResult, maxCharacters);

    if (outputPath === undefined) {
      return result;
    }

    await this.writeResult(
      "crawl",
      outputPath,
      serializeCrawlResult(result, outputFormat),
      request.overwrite,
    );

    return { ...result, outputPath };
  }

  async map(request: MapRequest): Promise<MapOperationResult> {
    const outputFormat = validateOutputFormat(request.outputFormat);
    const outputPath = validateOutputPath(
      request.outputPath,
      outputFormat,
      "map",
    );
    const provider = selectMapProvider(
      request.provider,
      Boolean(this.tavily.config.apiKey),
    );
    const validated = validateMapRequest({
      url: request.url,
      limit: request.limit ?? defaultMapLimit,
      signal: request.signal,
    });
    const result = await this.readThroughCache(
      MAP_CACHE_NAMESPACE,
      createCacheKey(provider, validated.url, validated.limit),
      request.fresh,
      () => this.tavily.map(validated),
    );

    if (outputPath === undefined) {
      return result;
    }

    await this.writeResult(
      "map",
      outputPath,
      serializeMapResult(result, outputFormat),
      request.overwrite,
    );

    return { ...result, outputPath };
  }

  private async readThroughCache<T>(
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

  private selectProvider(requested: FetchProvider | undefined): FetchProvider {
    return selectFetchProvider(
      requested,
      this.defaultProvider,
      Boolean(this.exa.config.apiKey),
      Boolean(this.tavily.config.apiKey),
    );
  }

  private capability(provider: FetchProvider): FetchCapability {
    return provider === "exa" ? this.exa : this.tavily;
  }

  private async writeResult(
    operation: "fetch" | "crawl" | "map",
    outputPath: string,
    contents: string,
    overwrite: boolean | undefined,
  ): Promise<void> {
    try {
      await this.outputWriter(outputPath, contents, {
        overwrite: overwrite === true,
      });
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(
          `${operation} output file already exists: ${outputPath}`,
        );
      }

      throw error;
    }
  }
}

export function selectFetchProvider(
  requested: FetchProvider | undefined,
  defaultProvider: FetchProvider | undefined,
  exaConfigured: boolean,
  tavilyConfigured: boolean,
): FetchProvider {
  const configured = {
    exa: exaConfigured,
    tavily: tavilyConfigured,
  } satisfies Record<FetchProvider, boolean>;
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!configured[selected]) {
      throw new Error(`fetch provider is not configured: ${selected}`);
    }

    return selected;
  }

  const configuredProviders = Object.entries(configured)
    .filter(([, isConfigured]) => isConfigured)
    .map(([provider]) => provider as FetchProvider);

  if (configuredProviders.length === 1) {
    return configuredProviders[0]!;
  }

  if (configuredProviders.length === 0) {
    throw new Error("no fetch providers are configured");
  }

  throw new Error(
    "multiple fetch providers are configured; set BLIP_FETCH_PROVIDER or select one explicitly",
  );
}

export function selectMapProvider(
  requested: FetchProvider | undefined,
  tavilyConfigured: boolean,
): "tavily" {
  if (requested !== undefined && requested !== "tavily") {
    throw new Error(`map is not supported by fetch provider: ${requested}`);
  }

  if (!tavilyConfigured) {
    throw new Error("no map providers are configured");
  }

  return "tavily";
}

export function serializeFetchResult(
  result: FetchResult,
  format: FetchOutputFormat,
): string {
  return format === "json"
    ? `${JSON.stringify(result, null, 2)}\n`
    : ensureTrailingNewline(result.content);
}

export function serializeCrawlResult(
  result: CrawlResult,
  format: FetchOutputFormat,
): string {
  if (format === "json") {
    return `${JSON.stringify(result, null, 2)}\n`;
  }

  return [result.root, ...result.pages].map(formatCrawlPage).join("\n---\n\n");
}

export function serializeMapResult(
  result: MapResult,
  format: FetchOutputFormat,
): string {
  return format === "json"
    ? `${JSON.stringify(result, null, 2)}\n`
    : ensureTrailingNewline(result.urls.join("\n"));
}

function formatCrawlPage(page: FetchPage): string {
  const heading = page.title ?? page.url;
  const content = page.content.trim();
  return `# ${heading}\n\nSource: ${page.url}\n\n${content}\n`;
}

function truncateFetchResult(
  result: FetchResult,
  maxCharacters: number | undefined,
): FetchResult {
  if (maxCharacters === undefined) {
    return result;
  }

  return {
    ...result,
    content: result.content.slice(0, maxCharacters),
  };
}

function truncateCrawlResult(
  result: CrawlResult,
  maxCharacters: number | undefined,
): CrawlResult {
  if (maxCharacters === undefined) {
    return result;
  }

  return {
    ...result,
    root: truncatePage(result.root, maxCharacters),
    pages: result.pages.map((page) => truncatePage(page, maxCharacters)),
  };
}

function truncatePage(page: FetchPage, maxCharacters: number): FetchPage {
  return {
    ...page,
    content: page.content.slice(0, maxCharacters),
  };
}

function validateOutputFormat(
  value: FetchOutputFormat | undefined,
): FetchOutputFormat {
  if (value === undefined) {
    return "markdown";
  }

  if (!(fetchOutputFormats as readonly unknown[]).includes(value)) {
    throw new TypeError("fetch output format is invalid");
  }

  return value;
}

function validateOutputPath(
  value: string | undefined,
  format: FetchOutputFormat,
  operation: "fetch" | "crawl" | "map",
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError(`${operation} output path must not be empty`);
  }

  const extension = extname(outputPath).toLowerCase();

  if (format === "json" && extension !== ".json") {
    throw new TypeError(
      `${operation} JSON output path must use the .json extension`,
    );
  }

  if (
    format === "markdown" &&
    extension !== ".md" &&
    extension !== ".markdown"
  ) {
    throw new TypeError(
      `${operation} Markdown output path must use the .md or .markdown extension`,
    );
  }

  return resolve(outputPath);
}

function createCacheKey(...values: unknown[]): string {
  return JSON.stringify(values);
}

function ensureTrailingNewline(value: string): string {
  return value.endsWith("\n") ? value : `${value}\n`;
}
