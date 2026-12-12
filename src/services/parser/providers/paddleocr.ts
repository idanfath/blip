import { basename } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import { defaultPaddleOcrConfig, type PaddleOcrConfig } from "../config.ts";
import type {
  PaddleOcrDocument,
  PaddleOcrModel,
  PaddleOcrProviderRequest,
} from "../types.ts";
import {
  normalizeContentType,
  readBoundedBytes,
  validateParseInputFile,
  validateParsePageSelection,
} from "../validation.ts";
import {
  parseControlPlaneJson,
  readRequiredRecord,
  readRequiredString,
  readSafeJobId,
} from "./paddleocr-json.ts";
import { materializePages } from "./paddleocr-pages.ts";
import {
  assertSafeRemoteHttpsUrl,
  normalizeBaseUrl,
  resolveSafeRedirectUrl,
} from "./paddleocr-urls.ts";

const paddleOcrModel: PaddleOcrModel = "PaddleOCR-VL-1.6";
const maxUploadBytes = 50 * 1024 * 1024;
const maxApiResponseBytes = 256 * 1024;
const maxJsonlBytes = 64 * 1024 * 1024;
const maxRedirects = 5;

type SleepFunction = (
  milliseconds: number,
  signal?: AbortSignal,
) => Promise<void>;

type PaddleOcrDependencies = {
  fetchFn: FetchFunction;
  sleep: SleepFunction;
};

export class PaddleOcrProvider {
  readonly config: PaddleOcrConfig;
  private readonly dependencies: PaddleOcrDependencies;

  constructor(
    config: Partial<PaddleOcrConfig> = {},
    dependencies: Partial<PaddleOcrDependencies> = {},
  ) {
    this.config = {
      ...defaultPaddleOcrConfig,
      ...config,
      accessToken: config.accessToken?.trim() || undefined,
      baseUrl: normalizeBaseUrl(
        config.baseUrl ?? defaultPaddleOcrConfig.baseUrl,
      ),
      requestTimeoutMs: validatePositiveMilliseconds(
        config.requestTimeoutMs ?? defaultPaddleOcrConfig.requestTimeoutMs,
        "PaddleOCR requestTimeoutMs",
      ),
      jobTimeoutMs: validatePositiveMilliseconds(
        config.jobTimeoutMs ?? defaultPaddleOcrConfig.jobTimeoutMs,
        "PaddleOCR jobTimeoutMs",
      ),
      pollIntervalMs: validatePositiveMilliseconds(
        config.pollIntervalMs ?? defaultPaddleOcrConfig.pollIntervalMs,
        "PaddleOCR pollIntervalMs",
      ),
    };
    this.dependencies = {
      fetchFn: dependencies.fetchFn ?? fetch,
      sleep: dependencies.sleep ?? sleep,
    };
  }

  async parse(request: PaddleOcrProviderRequest): Promise<PaddleOcrDocument> {
    const startedAt = performance.now();
    const accessToken = this.config.accessToken;

    if (!accessToken) {
      throw new Error("PaddleOCR access token is not configured");
    }

    const useDocOrientationClassify = validateOptionalBoolean(
      request.useDocOrientationClassify,
      "useDocOrientationClassify",
    );
    const useDocUnwarping = validateOptionalBoolean(
      request.useDocUnwarping,
      "useDocUnwarping",
    );
    const useChartRecognition = validateOptionalBoolean(
      request.useChartRecognition,
      "useChartRecognition",
    );
    const { path: inputPath } = await validateParseInputFile(
      request.inputPath,
      maxUploadBytes,
    );
    const pages = validateParsePageSelection(request.pages);
    const extractImages = request.extractImages === true;

    throwIfCancelled(request.signal);

    const deadline = startedAt + this.config.jobTimeoutMs;
    const jobId = await this.submitJob(
      inputPath,
      pages,
      {
        visualize: false,
        ...(useDocOrientationClassify !== undefined
          ? { useDocOrientationClassify }
          : {}),
        ...(useDocUnwarping !== undefined ? { useDocUnwarping } : {}),
        ...(useChartRecognition !== undefined ? { useChartRecognition } : {}),
      },
      accessToken,
      deadline,
      request.signal,
    );
    const jsonUrl = await this.pollForJsonUrl(
      jobId,
      accessToken,
      deadline,
      request.signal,
    );
    const jsonlDownload = await this.fetchRemoteBytes(
      jsonUrl,
      maxJsonlBytes,
      "PaddleOCR result download",
      deadline,
      request.signal,
    );
    const { signal } = request;
    const { pages: normalizedPages, images } = await materializePages(
      jsonlDownload.bytes,
      extractImages,
      (url, limit) =>
        this.fetchRemoteBytes(
          url,
          limit,
          "PaddleOCR embedded image download",
          deadline,
          signal,
        ),
    );
    const markdown = normalizedPages
      .map((page) => page.markdown)
      .filter((value): value is string => value !== undefined)
      .join("\n\n");

    return {
      provider: "paddleocr",
      inputPath,
      jobId,
      model: paddleOcrModel,
      pages: normalizedPages,
      markdown,
      text: markdown,
      ...(images !== undefined ? { images } : {}),
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  private async submitJob(
    inputPath: string,
    pages: string | undefined,
    optionalPayload: Record<string, boolean>,
    accessToken: string,
    deadline: number,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const form = new FormData();
    form.append("file", Bun.file(inputPath), basename(inputPath));
    form.append("model", paddleOcrModel);

    if (Object.keys(optionalPayload).length > 0) {
      form.append("optionalPayload", JSON.stringify(optionalPayload));
    }

    if (pages !== undefined) {
      form.append("pageRanges", pages);
    }

    const payload = await this.requestControlPlaneJson(
      `${this.config.baseUrl}/api/v2/ocr/jobs`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
        signal,
      },
      "job submission",
      deadline,
      this.config.jobTimeoutMs,
    );
    const data = readRequiredRecord(
      payload,
      "data",
      "PaddleOCR job submission",
    );
    return readSafeJobId(data);
  }

  private async pollForJsonUrl(
    jobId: string,
    accessToken: string,
    deadline: number,
    signal: AbortSignal | undefined,
  ): Promise<URL> {
    const url = `${this.config.baseUrl}/api/v2/ocr/jobs/${encodeURIComponent(jobId)}`;

    while (true) {
      throwIfCancelled(signal);
      const payload = await this.requestControlPlaneJson(
        url,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
        },
        "job polling",
        deadline,
      );
      const data = readRequiredRecord(payload, "data", "PaddleOCR job polling");
      const state = readRequiredString(data, "state", "PaddleOCR job polling");

      if (state === "done") {
        const resultUrl = readRequiredRecord(
          data,
          "resultUrl",
          "PaddleOCR job result",
        );
        const rawJsonUrl = readRequiredString(
          resultUrl,
          "jsonUrl",
          "PaddleOCR job result",
        );
        return assertSafeRemoteHttpsUrl(rawJsonUrl, "PaddleOCR result URL");
      }

      if (state === "failed") {
        throw new Error("PaddleOCR parse job failed");
      }

      if (state !== "pending" && state !== "running") {
        throw new Error("PaddleOCR parse job returned an invalid state");
      }

      const remaining = remainingMilliseconds(deadline);
      await this.dependencies.sleep(
        Math.min(this.config.pollIntervalMs, remaining),
        signal,
      );
      throwIfCancelled(signal);
    }
  }

  private async requestControlPlaneJson(
    url: string,
    init: RequestInit,
    operation: string,
    deadline: number,
    requestTimeoutCapMs = this.config.requestTimeoutMs,
  ): Promise<Record<string, unknown>> {
    const timeoutMs = Math.min(
      requestTimeoutCapMs,
      remainingMilliseconds(deadline),
    );
    const timeoutMessage = `PaddleOCR ${operation} timed out`;
    const failureMessage = `PaddleOCR ${operation} request failed`;
    const response = await this.fetchNormalizedResponse(
      url,
      { ...init, redirect: "error" },
      timeoutMs,
      init.signal,
      timeoutMessage,
      failureMessage,
    );
    const bytes = await readNormalizedBytes(
      response,
      maxApiResponseBytes,
      "PaddleOCR API response",
      init.signal,
      timeoutMessage,
      failureMessage,
    );
    return parseControlPlaneJson(response, bytes, operation);
  }

  private async fetchRemoteBytes(
    initialUrl: URL,
    limit: number,
    label: string,
    deadline: number,
    signal: AbortSignal | undefined,
  ): Promise<{ bytes: Uint8Array; contentType?: string }> {
    let currentUrl = assertSafeRemoteHttpsUrl(initialUrl.toString(), label);

    for (let redirects = 0; redirects <= maxRedirects; redirects += 1) {
      throwIfCancelled(signal);
      const timeoutMs = remainingMilliseconds(deadline);
      const timeoutMessage = `${label} timed out`;
      const failureMessage = `${label} failed`;
      const response = await this.fetchNormalizedResponse(
        currentUrl,
        { method: "GET", redirect: "manual", signal },
        timeoutMs,
        signal,
        timeoutMessage,
        failureMessage,
      );

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});

        if (!location) {
          throw new Error(`${label} returned an invalid redirect`);
        }

        if (redirects === maxRedirects) {
          throw new Error(`${label} exceeded the redirect limit`);
        }

        currentUrl = resolveSafeRedirectUrl(location, currentUrl, label);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`${label} failed with status ${response.status}`);
      }

      const bytes = await readNormalizedBytes(
        response,
        limit,
        label,
        signal,
        timeoutMessage,
        failureMessage,
      );
      return {
        bytes,
        contentType: normalizeContentType(response.headers.get("content-type")),
      };
    }

    throw new Error(`${label} exceeded the redirect limit`);
  }

  private async fetchNormalizedResponse(
    url: string | URL,
    init: RequestInit,
    timeoutMs: number,
    signal: AbortSignal | null | undefined,
    timeoutMessage: string,
    failureMessage: string,
  ): Promise<Response> {
    try {
      return await fetchWithTimeout(
        url,
        init,
        timeoutMs,
        this.dependencies.fetchFn,
      );
    } catch (error) {
      normalizeTransportError(error, signal, timeoutMessage, failureMessage);
    }
  }
}

async function readNormalizedBytes(
  response: Response,
  limit: number,
  sizeLabel: string,
  signal: AbortSignal | null | undefined,
  timeoutMessage: string,
  failureMessage: string,
): Promise<Uint8Array> {
  try {
    return await readBoundedBytes(response, limit, sizeLabel);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === `${sizeLabel} exceeds the size limit`
    ) {
      throw error;
    }
    normalizeTransportError(error, signal, timeoutMessage, failureMessage);
  }
}

function normalizeTransportError(
  error: unknown,
  signal: AbortSignal | null | undefined,
  timeoutMessage: string,
  failureMessage: string,
): never {
  if (signal?.aborted) {
    throw new Error("PaddleOCR request was cancelled");
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    throw new Error(timeoutMessage);
  }
  throw new Error(failureMessage);
}

function validatePositiveMilliseconds(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive number`);
  }
  return value;
}

function validateOptionalBoolean(
  value: unknown,
  name: string,
): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw new TypeError(`PaddleOCR ${name} must be a boolean`);
  }

  return value;
}

function remainingMilliseconds(deadline: number): number {
  const remaining = Math.ceil(deadline - performance.now());
  if (remaining <= 0) {
    throw new Error("PaddleOCR parse job timed out");
  }
  return remaining;
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new Error("PaddleOCR request was cancelled");
  }
}

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("PaddleOCR request was cancelled"));
  }

  return new Promise((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timeout = setTimeout(finish, milliseconds);
    const abort = () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      reject(new Error("PaddleOCR request was cancelled"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}
