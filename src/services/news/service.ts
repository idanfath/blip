import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type { GNewsProvider } from "./providers/gnews.ts";
import type {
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

    return await this.finish(result, outputPath, request.overwrite === true);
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

    return await this.finish(result, outputPath, request.overwrite === true);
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
