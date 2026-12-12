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

import { defaultSearchCacheTtlMs } from "./config.ts";
import {
  searchProviders,
  type ExaSearchRequest,
  type SearchCapability,
  type SearchOperationResult,
  type SearchProvider,
  type SearchRequest,
} from "./types.ts";
import {
  validateExaSearchOptions,
  validateSearchRequest,
} from "./validation.ts";

type SearchServiceOptions = {
  defaultProvider?: SearchProvider;
  outputWriter?: typeof writeOutputFile;
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const SEARCH_CACHE_NAMESPACE = "search:v1";

export class SearchService {
  readonly defaultProvider?: SearchProvider;
  private readonly outputWriter: typeof writeOutputFile;
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;

  constructor(
    readonly serper: SearchCapability,
    readonly tavily: SearchCapability,
    readonly exa: SearchCapability<ExaSearchRequest>,
    ...args:
      | [options: SearchServiceOptions]
      | [
          providerOrOptions?: SearchProvider,
          outputWriter?: typeof writeOutputFile,
          cacheOptions?: Pick<SearchServiceOptions, "cache" | "cacheTtlMs">,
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
      Boolean(this.serper.config.apiKey?.trim()),
      Boolean(this.tavily.config.apiKey?.trim()),
      Boolean(this.exa.config.apiKey?.trim()),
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
    const capability = this[provider];
    const key = createSearchCacheKey(provider, validated, exaOptions);
    const result = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
      SEARCH_CACHE_NAMESPACE,
      key,
      request.fresh,
      () =>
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
}

export function selectSearchProvider(
  requested: SearchProvider | undefined,
  defaultProvider: SearchProvider | undefined,
  serperConfigured: boolean,
  tavilyConfigured: boolean,
  exaConfigured: boolean,
): SearchProvider {
  return selectProvider(
    "search",
    "BLIP_SEARCH_PROVIDER",
    searchProviders,
    requested,
    defaultProvider,
    { serper: serperConfigured, tavily: tavilyConfigured, exa: exaConfigured },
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
