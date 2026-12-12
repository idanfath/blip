import { basename } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import { defaultLlamaParseConfig, type LlamaParseConfig } from "../config.ts";
import {
  llamaParseTiers,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type LlamaParseTier,
} from "../types.ts";
import {
  validateParseInputFile,
  validateParsePageSelection,
} from "../validation.ts";
import { downloadImages } from "./llamaparse-images.ts";
import {
  isRecord,
  readRecord,
  readRequiredString,
} from "./llamaparse-readers.ts";
import { normalizeParseResult } from "./llamaparse-result.ts";

const fastParseExpansions = ["text", "metadata"] as const;
const richParseExpansions = ["markdown", "text", "items", "metadata"] as const;

type LlamaParseDependencies = {
  fetchFn: FetchFunction;
  sleep: (milliseconds: number) => Promise<void>;
};

export class LlamaParseProvider {
  readonly config: LlamaParseConfig;
  private readonly dependencies: LlamaParseDependencies;

  constructor(
    config: Partial<LlamaParseConfig> = {},
    dependencies: Partial<LlamaParseDependencies> = {},
  ) {
    this.config = {
      ...defaultLlamaParseConfig,
      ...config,
      apiKey: config.apiKey?.trim() || undefined,
      baseUrl: normalizeBaseUrl(
        config.baseUrl ?? defaultLlamaParseConfig.baseUrl,
      ),
    };
    this.dependencies = {
      fetchFn: dependencies.fetchFn ?? fetch,
      sleep: dependencies.sleep ?? ((milliseconds) => Bun.sleep(milliseconds)),
    };
  }

  async parse(request: LlamaParseProviderRequest): Promise<LlamaParseDocument> {
    const startedAt = performance.now();
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Llama Cloud API key is not configured");
    }

    const { path: inputPath } = await validateParseInputFile(request.inputPath);
    const tier = validateTier(request.tier ?? this.config.defaultTier);
    const version = validateVersion(
      request.version ?? this.config.defaultVersion,
    );
    const pages = validateParsePageSelection(request.pages);
    const prompt = validatePrompt(request.prompt, tier);
    const extractImages = request.extractImages === true;

    if (extractImages && tier === "fast") {
      throw new TypeError(
        "LlamaParse embedded image extraction requires a non-fast tier",
      );
    }

    request.signal?.throwIfAborted();

    const fileId = await this.uploadFile(inputPath, apiKey, request.signal);
    const jobId = await this.createJob(
      fileId,
      tier,
      version,
      pages,
      prompt,
      extractImages,
      apiKey,
      request.signal,
    );
    const payload = await this.waitForResult(
      jobId,
      tier,
      extractImages,
      apiKey,
      request.signal,
    );
    const images = extractImages
      ? await downloadImages(
          payload,
          this.config.requestTimeoutMs,
          this.dependencies.fetchFn,
          request.signal,
        )
      : undefined;

    return normalizeParseResult(
      payload,
      inputPath,
      jobId,
      tier,
      version,
      images,
      Math.round(performance.now() - startedAt),
    );
  }

  private async uploadFile(
    inputPath: string,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const form = new FormData();
    form.append("file", Bun.file(inputPath), basename(inputPath));
    form.append("purpose", "parse");
    const payload = await this.requestJson(
      `${this.config.baseUrl}/api/v1/beta/files`,
      {
        method: "POST",
        headers: authorizationHeaders(apiKey),
        body: form,
        signal,
      },
      "file upload",
    );

    return readRequiredString(payload, "id", "LlamaParse file upload");
  }

  private async createJob(
    fileId: string,
    tier: LlamaParseTier,
    version: string,
    pages: string | undefined,
    prompt: string | undefined,
    extractImages: boolean,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const body = {
      file_id: fileId,
      tier,
      version,
      client_name: "blip",
      ...(pages ? { page_ranges: { target_pages: pages } } : {}),
      ...(prompt ? { agentic_options: { custom_prompt: prompt } } : {}),
      ...(extractImages
        ? { output_options: { images_to_save: ["embedded"] } }
        : {}),
    };
    const payload = await this.requestJson(
      `${this.config.baseUrl}/api/v2/parse`,
      {
        method: "POST",
        headers: {
          ...authorizationHeaders(apiKey),
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
      },
      "job creation",
    );

    return readRequiredString(payload, "id", "LlamaParse job creation");
  }

  private async waitForResult(
    jobId: string,
    tier: LlamaParseTier,
    extractImages: boolean,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const startedAt = performance.now();
    const url = new URL(`${this.config.baseUrl}/api/v2/parse/${jobId}`);

    const expansions =
      tier === "fast" ? fastParseExpansions : richParseExpansions;

    for (const expand of expansions) {
      url.searchParams.append("expand", expand);
    }

    if (extractImages) {
      url.searchParams.append("expand", "images_content_metadata");
    }

    while (performance.now() - startedAt < this.config.jobTimeoutMs) {
      signal?.throwIfAborted();
      const payload = await this.requestJson(
        url,
        { headers: authorizationHeaders(apiKey), signal },
        "job polling",
      );
      const job = readRecord(payload, "job", "LlamaParse parse result");
      const status = readRequiredString(job, "status", "LlamaParse parse job");

      if (status === "COMPLETED") {
        return payload;
      }

      if (status === "FAILED") {
        throw new Error("LlamaParse parse job failed");
      }

      if (status === "CANCELLED") {
        throw new Error("LlamaParse parse job was cancelled");
      }

      if (status !== "PENDING" && status !== "RUNNING") {
        throw new Error("LlamaParse parse job returned an invalid status");
      }

      await this.dependencies.sleep(this.config.pollIntervalMs);
    }

    throw new Error("LlamaParse parse job timed out");
  }

  private async requestJson(
    input: string | URL,
    init: RequestInit,
    operation: string,
  ): Promise<Record<string, unknown>> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        input,
        init,
        this.config.requestTimeoutMs,
        this.dependencies.fetchFn,
      );
    } catch (error) {
      if (init.signal?.aborted) {
        throw new Error("LlamaParse request was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`LlamaParse ${operation} timed out`);
      }

      throw new Error(`LlamaParse ${operation} request failed`);
    }

    if (!response.ok) {
      throw new Error(
        `LlamaParse ${operation} failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error(`LlamaParse ${operation} returned invalid JSON`);
    }

    if (!isRecord(payload)) {
      throw new Error(`LlamaParse ${operation} returned an invalid response`);
    }

    return payload;
  }
}

function validateTier(value: LlamaParseTier): LlamaParseTier {
  if (!llamaParseTiers.includes(value)) {
    throw new TypeError(
      `LlamaParse tier must be one of: ${llamaParseTiers.join(", ")}`,
    );
  }

  return value;
}

function validateVersion(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("LlamaParse version must not be empty");
  }

  return normalized;
}

function validatePrompt(
  value: string | undefined,
  tier: LlamaParseTier,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("LlamaParse prompt must not be empty");
  }

  if (tier === "fast") {
    throw new TypeError("LlamaParse prompt requires a non-fast tier");
  }

  return normalized;
}

function authorizationHeaders(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}` };
}

function normalizeBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, "");

  if (!normalized) {
    throw new TypeError("Llama Cloud base URL must not be empty");
  }

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    throw new TypeError("Llama Cloud base URL must be a valid HTTPS URL");
  }

  if (url.protocol !== "https:") {
    throw new TypeError("Llama Cloud base URL must use HTTPS");
  }

  return normalized;
}
