import {
  readThroughCache,
  type ResultCache,
} from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import { selectProvider } from "@src/shared/providers/select-provider.ts";
import { extname, resolve } from "node:path";

import {
  defaultCrawlLimit,
  defaultFetchCacheTtlMs,
  defaultMapLimit,
} from "./config.ts";
import {
  fetchOutputFormats,
  fetchProviders,
  type CrawlOperationResult,
  type CrawlRequest,
  type CrawlResult,
  type FetchCapability,
  type FetchOperationResult,
  type FetchOutputFormat,
  type FetchPage,
  type FetchProvider,
  type FetchRequest,
  type FetchResult,
  type MapCapability,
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

type FetchServiceOptions = {
  defaultProvider?: FetchProvider;
  outputWriter?: typeof writeOutputFile;
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const FETCH_CACHE_NAMESPACE = "fetch:v1";
const CRAWL_CACHE_NAMESPACE = "crawl:v1";
const MAP_CACHE_NAMESPACE = "map:v1";

export class FetchService {
  readonly defaultProvider?: FetchProvider;
  private readonly outputWriter: typeof writeOutputFile;
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;

  constructor(
    readonly exa: FetchCapability,
    readonly tavily: FetchCapability & MapCapability,
    ...args:
      | [options: FetchServiceOptions]
      | [
          providerOrOptions?: FetchProvider,
          outputWriter?: typeof writeOutputFile,
          cacheOptions?: Pick<FetchServiceOptions, "cache" | "cacheTtlMs">,
        ]
  ) {
    const [providerOrOptions, outputWriter, cacheOptions] = args;
    if (typeof providerOrOptions === "object" && args.length > 1) {
      throw new TypeError("cannot mix named and positional service options");
    }
    const options =
      typeof providerOrOptions === "object"
        ? providerOrOptions
        : { ...cacheOptions, defaultProvider: providerOrOptions, outputWriter };
    this.defaultProvider = options.defaultProvider;
    this.outputWriter = options.outputWriter ?? writeOutputFile;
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
    const fullResult = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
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
    const fullResult = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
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
      Boolean(this.tavily.config.apiKey?.trim()),
    );
    const validated = validateMapRequest({
      url: request.url,
      limit: request.limit ?? defaultMapLimit,
      signal: request.signal,
    });
    const result = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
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

  private selectProvider(requested: FetchProvider | undefined): FetchProvider {
    return selectFetchProvider(
      requested,
      this.defaultProvider,
      Boolean(this.exa.config.apiKey?.trim()),
      Boolean(this.tavily.config.apiKey?.trim()),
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
  return selectProvider(
    "fetch",
    "BLIP_FETCH_PROVIDER",
    fetchProviders,
    requested,
    defaultProvider,
    { exa: exaConfigured, tavily: tavilyConfigured },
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
