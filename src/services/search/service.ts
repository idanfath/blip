import type { SqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import { defaultSearchCacheTtlMs } from "./config.ts";
import type { ExaProvider } from "./providers/exa.ts";
import type { SerperProvider } from "./providers/serper.ts";
import type { TavilyProvider } from "./providers/tavily.ts";
import type {
  SearchOperationResult,
  SearchProvider,
  SearchRequest,
  SearchResult,
} from "./types.ts";
import {
  validateExaSearchOptions,
  validateSearchRequest,
} from "./validation.ts";

type SearchCapability = {
  config: { apiKey?: string };
  search: (request: SearchRequest) => Promise<SearchOperationResult>;
};

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

type ResultCache = Pick<SqliteCache, "get" | "set">;

type SearchServiceOptions = {
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const SEARCH_CACHE_NAMESPACE = "search:v1";

export class SearchService {
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;

  constructor(
    readonly serper: Pick<SerperProvider, "config" | "search">,
    readonly tavily: Pick<TavilyProvider, "config" | "search">,
    readonly exa: Pick<ExaProvider, "config" | "search">,
    readonly defaultProvider?: SearchProvider,
    private readonly outputWriter: OutputWriter = writeOutputFile,
    options: SearchServiceOptions = {},
  ) {
    this.cache = options.cache;
    this.cacheTtlMs = options.cacheTtlMs ?? defaultSearchCacheTtlMs;

    if (!Number.isSafeInteger(this.cacheTtlMs) || this.cacheTtlMs < 1) {
      throw new TypeError("search cache TTL must be a positive integer");
    }
  }

  async search(request: SearchRequest): Promise<SearchOperationResult> {
    const outputPath =
      request.outputPath === undefined
        ? undefined
        : validateOutputPath(request.outputPath);
    const provider = selectSearchProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.serper.config.apiKey),
      Boolean(this.tavily.config.apiKey),
      Boolean(this.exa.config.apiKey),
    );
    validateProviderOptions(request, provider);

    const validated = validateSearchRequest({
      query: request.query,
      maxResults: request.maxResults,
      signal: request.signal,
    });
    const exaOptions =
      provider === "exa"
        ? validateExaSearchOptions({
            searchType: request.searchType,
            category: request.category,
            country: request.country,
          })
        : undefined;
    const capability = this[provider] as SearchCapability;
    const key = createSearchCacheKey(provider, validated, exaOptions);
    const result = await this.readThroughCache(key, request.fresh, () =>
      capability.search({
        ...validated,
        ...(exaOptions ?? {}),
      }),
    );

    if (outputPath === undefined) {
      return result;
    }

    try {
      await this.outputWriter(
        outputPath,
        `${JSON.stringify(result, null, 2)}\n`,
        { overwrite: request.overwrite === true },
      );
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`search output file already exists: ${outputPath}`);
      }

      throw error;
    }

    return {
      ...result,
      outputPath,
    };
  }

  private async readThroughCache(
    key: string,
    fresh: boolean | undefined,
    load: () => Promise<SearchResult>,
  ): Promise<SearchResult> {
    if (!fresh) {
      const cached = this.cache?.get<SearchResult>(SEARCH_CACHE_NAMESPACE, key);

      if (cached !== undefined) {
        return cached;
      }
    }

    const result = await load();
    this.cache?.set(SEARCH_CACHE_NAMESPACE, key, result, this.cacheTtlMs);
    return result;
  }
}

export function selectSearchProvider(
  requested: SearchProvider | undefined,
  defaultProvider: SearchProvider | undefined,
  serperConfigured: boolean,
  tavilyConfigured: boolean,
  exaConfigured: boolean,
): SearchProvider {
  const configured = {
    serper: serperConfigured,
    tavily: tavilyConfigured,
    exa: exaConfigured,
  } satisfies Record<SearchProvider, boolean>;
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!configured[selected]) {
      throw new Error(`search provider is not configured: ${selected}`);
    }

    return selected;
  }

  const configuredProviders = Object.entries(configured)
    .filter(([, isConfigured]) => isConfigured)
    .map(([provider]) => provider as SearchProvider);

  if (configuredProviders.length === 1) {
    return configuredProviders[0]!;
  }

  if (configuredProviders.length === 0) {
    throw new Error("no search providers are configured");
  }

  throw new Error(
    "multiple search providers are configured; set BLIP_SEARCH_PROVIDER or select one explicitly",
  );
}

function validateProviderOptions(
  request: SearchRequest,
  provider: SearchProvider,
): void {
  if (
    provider !== "exa" &&
    (request.searchType !== undefined ||
      request.category !== undefined ||
      request.country !== undefined)
  ) {
    throw new TypeError("search type, category, and country require Exa");
  }
}

function createSearchCacheKey(
  provider: SearchProvider,
  request: { query: string; maxResults: number },
  exaOptions:
    | {
        searchType: string;
        category?: string;
        country?: string;
      }
    | undefined,
): string {
  return JSON.stringify(
    exaOptions
      ? [
          provider,
          request.query,
          request.maxResults,
          exaOptions.searchType,
          exaOptions.category ?? null,
          exaOptions.country ?? null,
        ]
      : [provider, request.query, request.maxResults],
  );
}

function validateOutputPath(value: string): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("search output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== ".json") {
    throw new TypeError("search output path must use the .json extension");
  }

  return resolve(outputPath);
}
