import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import { extname, resolve } from "node:path";

import type { VertexVideoConfig } from "../config.ts";
import type {
  GenerateVideoRequest,
  GenerateVideoResult,
  VideoAspectRatio,
} from "../types.ts";
import {
  validateVideoAspectRatio,
  validateVideoGenerationSeconds,
  validateVideoPrompt,
  validateVertexVideoModel,
} from "../validation.ts";

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

type SleepFunction = (
  milliseconds: number,
  signal?: AbortSignal,
) => Promise<void>;

const pollIntervalMs = 5_000;
const completedStatus = "completed";
const failedStatus = "failed";
const activeStatuses = ["queued", "in_progress"] as const;

export class VertexVideoProvider {
  constructor(
    readonly config: VertexVideoConfig,
    private readonly fetchFn: FetchFunction = fetch,
    private readonly outputWriter: OutputWriter = writeOutputFile,
    private readonly sleepFn: SleepFunction = sleep,
  ) {}

  async generate(request: GenerateVideoRequest): Promise<GenerateVideoResult> {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("Bifrost API key is not configured");
    }

    if (request.overwrite === true && request.outputPath === undefined) {
      throw new TypeError("video overwrite requires an output path");
    }

    const prompt = validateVideoPrompt(request.prompt);
    const model = validateVertexVideoModel(
      request.model ?? this.config.defaultModel,
    );
    const seconds = validateVideoGenerationSeconds(request.seconds ?? 4);
    const aspectRatio = validateVideoAspectRatio(request.aspectRatio ?? "16:9");
    const outputPath =
      request.outputPath === undefined
        ? undefined
        : validateOutputPath(request.outputPath);
    const startedAt = performance.now();
    const deadline = startedAt + this.config.timeoutMs;
    const headers = {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    };

    const created = await this.fetchJson(
      `${this.config.baseUrl}/videos`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          prompt,
          seconds: String(seconds),
          size: aspectToSize(aspectRatio),
        }),
        signal: request.signal,
      },
      deadline,
    );
    const job = readVideoJob(created, true);
    let status = job.status;

    while (status !== completedStatus) {
      if (status === failedStatus) {
        throw new Error("Vertex video generation failed");
      }

      if (!(activeStatuses as readonly string[]).includes(status)) {
        throw new Error("Vertex video generation returned an invalid status");
      }

      const remaining = remainingMilliseconds(deadline);
      await this.sleepFn(Math.min(pollIntervalMs, remaining), request.signal);
      const payload = await this.fetchJson(
        `${this.config.baseUrl}/videos/${job.id}`,
        {
          method: "GET",
          headers: { authorization: `Bearer ${apiKey}` },
          signal: request.signal,
        },
        deadline,
      );
      status = readVideoJob(payload, false).status;
    }

    const response = await this.fetchResponse(
      `${this.config.baseUrl}/videos/${job.id}/content`,
      {
        method: "GET",
        headers: { authorization: `Bearer ${apiKey}` },
        signal: request.signal,
      },
      deadline,
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    validateMp4(bytes);

    if (outputPath !== undefined) {
      try {
        await this.outputWriter(outputPath, bytes, {
          overwrite: request.overwrite === true,
        });
      } catch (error) {
        if (isFileExistsError(error)) {
          throw new Error(`video output file already exists: ${outputPath}`);
        }
        throw error;
      }
    }

    return {
      provider: "vertex",
      model,
      prompt,
      seconds,
      aspectRatio,
      video: new Blob([bytes], { type: "video/mp4" }),
      contentType: "video/mp4",
      ...(outputPath ? { outputPath } : {}),
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  private async fetchJson(
    url: string,
    init: RequestInit,
    deadline: number,
  ): Promise<unknown> {
    const response = await this.fetchResponse(url, init, deadline);

    try {
      return await response.json();
    } catch {
      throw new Error("Vertex video generation returned invalid JSON");
    }
  }

  private async fetchResponse(
    url: string,
    init: RequestInit,
    deadline: number,
  ): Promise<Response> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        init,
        remainingMilliseconds(deadline),
        this.fetchFn,
      );
    } catch (error) {
      if (init.signal?.aborted) {
        throw new Error("Vertex video generation was cancelled");
      }
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Vertex video generation timed out");
      }
      throw new Error("Vertex video generation request failed");
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("Vertex video generation was rate limited");
      }
      throw new Error(
        `Vertex video generation failed with status ${response.status}`,
      );
    }

    return response;
  }
}

function readVideoJob(
  payload: unknown,
  requireId: boolean,
): { id: string; status: string } {
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Vertex video generation returned an invalid response");
  }

  const record = payload as Record<string, unknown>;
  const status = record.status;
  if (typeof status !== "string" || !status.trim()) {
    throw new Error("Vertex video generation returned an invalid status");
  }

  const id = record.id;
  if (requireId) {
    if (typeof id !== "string" || !isSafeJobId(id)) {
      throw new Error("Vertex video generation returned an invalid job ID");
    }
    return { id, status };
  }

  return { id: typeof id === "string" ? id : "", status };
}

function isSafeJobId(value: string): boolean {
  const id = value.trim();
  return Boolean(id) && !/[\\/?#]/.test(id);
}

function remainingMilliseconds(deadline: number): number {
  const remaining = Math.ceil(deadline - performance.now());
  if (remaining <= 0) {
    throw new Error("Vertex video generation timed out");
  }
  return remaining;
}

function aspectToSize(aspectRatio: VideoAspectRatio): string {
  return aspectRatio === "16:9" ? "1280x720" : "720x1280";
}

function validateOutputPath(value: string): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("video output path must not be empty");
  }
  if (extname(outputPath).toLowerCase() !== ".mp4") {
    throw new TypeError("video output path must use the .mp4 extension");
  }

  return resolve(outputPath);
}

function validateMp4(bytes: Uint8Array): void {
  if (
    bytes.length < 12 ||
    bytes[4] !== 0x66 ||
    bytes[5] !== 0x74 ||
    bytes[6] !== 0x79 ||
    bytes[7] !== 0x70
  ) {
    throw new Error("Vertex video generation returned invalid MP4 data");
  }
}

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("Vertex video generation was cancelled"));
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
      reject(new Error("Vertex video generation was cancelled"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}
