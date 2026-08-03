import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type { SerperProvider } from "./providers/serper.ts";
import type { TavilyProvider } from "./providers/tavily.ts";
import type {
  SearchOperationResult,
  SearchProvider,
  SearchRequest,
} from "./types.ts";

type SerperCapability = Pick<SerperProvider, "config" | "search">;
type TavilyCapability = Pick<TavilyProvider, "config" | "search">;
type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

export class SearchService {
  constructor(
    readonly serper: SerperCapability,
    readonly tavily: TavilyCapability,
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
    );
    const capability = provider === "serper" ? this.serper : this.tavily;
    const result = await capability.search({
      query: request.query,
      maxResults: request.maxResults,
      signal: request.signal,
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
): SearchProvider {
  const selected = requested ?? defaultProvider;

  if (selected) {
    const configured =
      selected === "serper" ? serperConfigured : tavilyConfigured;

    if (!configured) {
      throw new Error(`search provider is not configured: ${selected}`);
    }

    return selected;
  }

  if (serperConfigured && !tavilyConfigured) {
    return "serper";
  }

  if (tavilyConfigured && !serperConfigured) {
    return "tavily";
  }

  if (!serperConfigured && !tavilyConfigured) {
    throw new Error("no search providers are configured");
  }

  throw new Error(
    "multiple search providers are configured; set BLIP_SEARCH_PROVIDER or select one explicitly",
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
