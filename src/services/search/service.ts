import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type { ExaProvider } from "./providers/exa.ts";
import type { SerperProvider } from "./providers/serper.ts";
import type { TavilyProvider } from "./providers/tavily.ts";
import type {
  SearchOperationResult,
  SearchProvider,
  SearchRequest,
} from "./types.ts";

type SearchCapability = {
  config: { apiKey?: string };
  search: (request: SearchRequest) => Promise<SearchOperationResult>;
};
type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

export class SearchService {
  constructor(
    readonly serper: Pick<SerperProvider, "config" | "search">,
    readonly tavily: Pick<TavilyProvider, "config" | "search">,
    readonly exa: Pick<ExaProvider, "config" | "search">,
    readonly defaultProvider?: SearchProvider,
    private readonly outputWriter: OutputWriter = writeOutputFile,
  ) {}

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
    const capability = this[provider] as SearchCapability;
    const result = await capability.search({
      query: request.query,
      maxResults: request.maxResults,
      signal: request.signal,
      ...(provider === "exa"
        ? {
            searchType: request.searchType,
            category: request.category,
            country: request.country,
          }
        : {}),
    });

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
