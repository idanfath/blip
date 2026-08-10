import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type { VertexImageConfig } from "../config.ts";
import type { GenerateImageRequest, GenerateImageResult } from "../types.ts";
import {
  validateImageAspectRatio,
  validateImageGenerationInputs,
  validateImagePrompt,
  validateVertexImageModel,
} from "../validation.ts";

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export class VertexImageProvider {
  constructor(
    readonly config: VertexImageConfig,
    private readonly fetchFn: FetchFunction = fetch,
    private readonly outputWriter: OutputWriter = writeOutputFile,
  ) {}

  async generate(request: GenerateImageRequest): Promise<GenerateImageResult> {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("Bifrost API key is not configured");
    }

    if (request.overwrite === true && request.outputPath === undefined) {
      throw new TypeError("image overwrite requires an output path");
    }

    const prompt = validateImagePrompt(request.prompt);
    const model = validateVertexImageModel(
      request.model ?? this.config.defaultModel,
    );
    const images = validateImageGenerationInputs(request.images);
    const aspectRatio =
      request.aspectRatio === undefined
        ? undefined
        : validateImageAspectRatio(request.aspectRatio);

    if (images.length > 0 && aspectRatio !== undefined) {
      throw new TypeError(
        "image aspect ratio is not supported with input images",
      );
    }

    const outputPath =
      request.outputPath === undefined
        ? undefined
        : validateOutputPath(request.outputPath);
    const startedAt = performance.now();
    let response: Response;

    try {
      response = await fetchWithTimeout(
        `${this.config.baseUrl}/images/${images.length > 0 ? "edits" : "generations"}`,
        createRequestInit(
          apiKey,
          prompt,
          model,
          aspectRatio,
          images,
          request.signal,
        ),
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Vertex image generation timed out");
      }

      throw new Error("Vertex image generation request failed");
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("Vertex image generation was rate limited");
      }

      throw new Error(
        `Vertex image generation failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Vertex image generation returned invalid JSON");
    }

    const bytes = readImageBytes(payload);
    const image = new Blob([bytes], { type: "image/png" });

    if (outputPath !== undefined) {
      try {
        await this.outputWriter(outputPath, bytes, {
          overwrite: request.overwrite === true,
        });
      } catch (error) {
        if (isFileExistsError(error)) {
          throw new Error(`image output file already exists: ${outputPath}`);
        }

        throw error;
      }
    }

    return {
      provider: "vertex",
      model,
      prompt,
      ...(aspectRatio ? { aspectRatio } : {}),
      inputImageCount: images.length,
      image,
      contentType: "image/png",
      ...(outputPath ? { outputPath } : {}),
      durationMs: Math.round(performance.now() - startedAt),
    };
  }
}

function createRequestInit(
  apiKey: string,
  prompt: string,
  model: string,
  aspectRatio: string | undefined,
  images: ReturnType<typeof validateImageGenerationInputs>,
  signal: AbortSignal | undefined,
): RequestInit {
  if (images.length === 0) {
    return {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        prompt,
        response_format: "b64_json",
        ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
      }),
      signal,
    };
  }

  const body = new FormData();
  body.append("model", model);
  body.append("prompt", prompt);

  for (const image of images) {
    body.append("image[]", image.content, image.fileName);
  }

  body.append("response_format", "b64_json");
  body.append("output_format", "png");

  return {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body,
    signal,
  };
}

function readImageBytes(payload: unknown): Uint8Array {
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Vertex image generation returned an invalid response");
  }

  const record = payload as Record<string, unknown>;

  if (record.output_format !== undefined && record.output_format !== "png") {
    throw new Error("Vertex image generation returned an unsupported format");
  }

  if (!Array.isArray(record.data) || record.data.length !== 1) {
    throw new Error("Vertex image generation must return exactly one image");
  }

  const first = record.data[0];

  if (typeof first !== "object" || first === null) {
    throw new Error("Vertex image generation returned an invalid response");
  }

  const base64 = (first as Record<string, unknown>).b64_json;

  if (typeof base64 !== "string" || !base64.trim()) {
    throw new Error("Vertex image generation returned no image data");
  }

  let bytes: Uint8Array;

  try {
    bytes = Uint8Array.fromBase64(base64);
  } catch {
    throw new Error("Vertex image generation returned invalid image data");
  }

  if (
    bytes.length <= PNG_SIGNATURE.length ||
    !PNG_SIGNATURE.every((value, index) => bytes[index] === value)
  ) {
    throw new Error("Vertex image generation returned invalid PNG data");
  }

  return bytes;
}

function validateOutputPath(value: string): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("image output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== ".png") {
    throw new TypeError("image output path must use the .png extension");
  }

  return resolve(outputPath);
}
