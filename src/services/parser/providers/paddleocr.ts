import { basename, extname } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import { defaultPaddleOcrConfig, type PaddleOcrConfig } from "../config.ts";
import {
  paddleOcrModels,
  type PaddleOcrDocument,
  type PaddleOcrModel,
  type PaddleOcrProviderRequest,
  type ParsedImageAsset,
  type ParsedPage,
} from "../types.ts";
import {
  validateParseInputFile,
  validateParsePageSelection,
} from "../validation.ts";

const maxInputBytes = 50_000_000;
const maxResultBytes = 64 * 1024 * 1024;
const maxImageBytes = 25 * 1024 * 1024;
const maxImagesBytes = 250 * 1024 * 1024;
const documentModels = new Set<PaddleOcrModel>([
  "PaddleOCR-VL",
  "PaddleOCR-VL-1.5",
  "PP-StructureV3",
]);
const imageTypes = new Map([
  [".gif", "image/gif"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

type PaddleOcrDependencies = {
  fetchFn: FetchFunction;
  sleep: (milliseconds: number) => Promise<void>;
};

type CompletedJob = {
  resultUrl: URL;
};

type NormalizedResults = {
  pages: ParsedPage[];
  images?: ParsedImageAsset[];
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
    };
    this.dependencies = {
      fetchFn: dependencies.fetchFn ?? fetch,
      sleep: dependencies.sleep ?? ((milliseconds) => Bun.sleep(milliseconds)),
    };
  }

  async parse(request: PaddleOcrProviderRequest): Promise<PaddleOcrDocument> {
    const startedAt = performance.now();
    const accessToken = this.config.accessToken;

    if (!accessToken) {
      throw new Error("PaddleOCR access token is not configured");
    }

    const model = validateModel(request.model ?? this.config.defaultModel);
    const pages = validateParsePageSelection(request.pages);
    const extractImages = request.extractImages === true;

    if (extractImages && !documentModels.has(model)) {
      throw new TypeError("PP-OCRv5 does not extract embedded images");
    }

    const input = await validateParseInputFile(
      request.inputPath,
      maxInputBytes,
    );
    request.signal?.throwIfAborted();
    const jobId = await this.submit(
      input.path,
      model,
      pages,
      extractImages,
      accessToken,
      request.signal,
    );
    const completed = await this.waitForResult(
      jobId,
      accessToken,
      request.signal,
    );
    const resultText = await this.requestText(
      completed.resultUrl,
      { signal: request.signal },
      "result download",
      maxResultBytes,
    );
    const normalized = await this.normalizeResults(
      resultText,
      model,
      pages,
      extractImages,
      request.signal,
    );

    if (normalized.pages.length === 0) {
      throw new Error("PaddleOCR completed without parsed pages");
    }

    return {
      provider: "paddleocr",
      inputPath: input.path,
      jobId,
      model,
      pages: normalized.pages,
      markdown: normalized.pages
        .map((page) => page.markdown ?? "")
        .join("\n\n"),
      text: normalized.pages.map((page) => page.text ?? "").join("\n\n"),
      ...(normalized.images !== undefined ? { images: normalized.images } : {}),
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  private async submit(
    inputPath: string,
    model: PaddleOcrModel,
    pages: string | undefined,
    extractImages: boolean,
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const form = new FormData();
    form.append("file", Bun.file(inputPath), basename(inputPath));
    form.append("model", model);
    form.append(
      "optionalPayload",
      JSON.stringify(optionalPayload(model, extractImages)),
    );
    if (pages) {
      form.append("pageRanges", pages);
    }

    const payload = await this.requestJson(
      `${this.config.baseUrl}/api/v2/ocr/jobs`,
      {
        method: "POST",
        headers: authorizationHeaders(accessToken),
        body: form,
        signal,
      },
      "job submission",
    );
    const data = readRecord(payload.data, "PaddleOCR job submission");
    return readRequiredString(data.jobId, "PaddleOCR job submission");
  }

  private async waitForResult(
    jobId: string,
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<CompletedJob> {
    const startedAt = performance.now();

    while (performance.now() - startedAt < this.config.jobTimeoutMs) {
      signal?.throwIfAborted();
      const payload = await this.requestJson(
        `${this.config.baseUrl}/api/v2/ocr/jobs/${encodeURIComponent(jobId)}`,
        { headers: authorizationHeaders(accessToken), signal },
        "job polling",
      );
      const data = readRecord(payload.data, "PaddleOCR job polling");
      const state = readRequiredString(data.state, "PaddleOCR job polling");

      if (state === "done") {
        const resultUrl = readRecord(data.resultUrl, "PaddleOCR completed job");
        return {
          resultUrl: readHttpsUrl(
            resultUrl.jsonUrl,
            "PaddleOCR result download",
          ),
        };
      }

      if (state === "failed") {
        throw new Error("PaddleOCR parse job failed");
      }

      if (state !== "pending" && state !== "running") {
        throw new Error("PaddleOCR parse job returned an invalid status");
      }

      await this.dependencies.sleep(this.config.pollIntervalMs);
    }

    throw new Error("PaddleOCR parse job timed out");
  }

  private async normalizeResults(
    jsonLines: string,
    model: PaddleOcrModel,
    pageSelection: string | undefined,
    extractImages: boolean,
    signal?: AbortSignal,
  ): Promise<NormalizedResults> {
    const results = parseJsonLines(jsonLines);
    const pageNumbers = expandPageSelection(pageSelection);
    const pages: ParsedPage[] = [];
    const images: ParsedImageAsset[] = [];
    let totalImageBytes = 0;

    for (const result of results) {
      const entries = documentModels.has(model)
        ? readArray(result.layoutParsingResults, "layoutParsingResults")
        : readArray(result.ocrResults, "ocrResults");

      for (const entry of entries) {
        const pageNumber = pageNumbers[pages.length] ?? pages.length + 1;

        if (documentModels.has(model)) {
          const markdownResult = readRecord(
            entry.markdown,
            "PaddleOCR document result",
          );
          let markdown = readString(
            markdownResult.text,
            "PaddleOCR document result",
            true,
          );

          if (extractImages) {
            const imageValues = readOptionalRecord(markdownResult.images);

            for (const [sourceName, sourceUrl] of Object.entries(imageValues)) {
              const image = await this.downloadImage(
                sourceName,
                sourceUrl,
                pageNumber,
                images.length,
                signal,
              );
              totalImageBytes += image.sizeBytes;
              if (totalImageBytes > maxImagesBytes) {
                throw new Error(
                  "PaddleOCR embedded images exceed the total size limit",
                );
              }
              markdown = markdown.split(sourceName).join(image.filename);
              images.push(image);
            }
          }

          pages.push({ pageNumber, markdown, text: markdown });
          continue;
        }

        const pruned = readRecord(entry.prunedResult, "PaddleOCR OCR result");
        const texts = readStringArray(pruned.rec_texts);
        const text = texts.join("\n");
        pages.push({
          pageNumber,
          markdown: text,
          text,
          items: texts.map((value) => ({ type: "text", text: value })),
        });
      }
    }

    return {
      pages,
      ...(extractImages ? { images } : {}),
    };
  }

  private async downloadImage(
    sourceName: string,
    sourceUrl: unknown,
    pageNumber: number,
    index: number,
    signal?: AbortSignal,
  ): Promise<ParsedImageAsset> {
    const extension = extname(sourceName).toLowerCase();
    const contentType = imageTypes.get(extension);

    if (!contentType) {
      throw new Error("PaddleOCR returned an unsupported embedded image type");
    }

    const url = readHttpsUrl(sourceUrl, "PaddleOCR embedded image");
    const bytes = await this.requestBytes(
      url,
      { signal },
      "embedded image download",
      maxImageBytes,
    );

    if (!hasImageSignature(bytes, contentType)) {
      throw new Error("PaddleOCR embedded image content was invalid");
    }

    const filename = `page-${pageNumber}-image-${index + 1}${extension}`;
    return {
      index,
      filename,
      contentType,
      sizeBytes: bytes.byteLength,
      image: new Blob([bytes], { type: contentType }),
    };
  }

  private async requestJson(
    input: string | URL,
    init: RequestInit,
    operation: string,
  ): Promise<Record<string, unknown>> {
    const text = await this.requestText(input, init, operation, maxResultBytes);
    let payload: unknown;

    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`PaddleOCR ${operation} returned invalid JSON`);
    }

    const record = readRecord(payload, `PaddleOCR ${operation}`);
    if (record.code !== 0) {
      const code = Number.isSafeInteger(record.code) ? record.code : "unknown";
      throw new Error(`PaddleOCR ${operation} failed with code ${code}`);
    }

    return record;
  }

  private async requestText(
    input: string | URL,
    init: RequestInit,
    operation: string,
    limit: number,
  ): Promise<string> {
    const bytes = await this.requestBytes(input, init, operation, limit);
    return new TextDecoder().decode(bytes);
  }

  private async requestBytes(
    input: string | URL,
    init: RequestInit,
    operation: string,
    limit: number,
  ): Promise<Uint8Array> {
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
        throw new Error(`PaddleOCR ${operation} was cancelled`);
      }
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`PaddleOCR ${operation} timed out`);
      }
      throw new Error(`PaddleOCR ${operation} request failed`);
    }

    const bytes = await readBoundedBytes(response, limit, operation);

    if (!response.ok) {
      const code = readProviderErrorCode(bytes);
      throw new Error(
        `PaddleOCR ${operation} failed with status ${response.status}${code === undefined ? "" : ` and code ${code}`}`,
      );
    }

    return bytes;
  }
}

function validateModel(value: PaddleOcrModel): PaddleOcrModel {
  if (!(paddleOcrModels as readonly string[]).includes(value)) {
    throw new TypeError(
      `PaddleOCR model must be one of: ${paddleOcrModels.join(", ")}`,
    );
  }
  return value;
}

function optionalPayload(
  model: PaddleOcrModel,
  extractImages: boolean,
): Record<string, boolean> {
  if (model === "PP-OCRv5") {
    return {
      useDocOrientationClassify: false,
      useDocUnwarping: false,
      useTextlineOrientation: false,
      visualize: false,
    };
  }

  return {
    useDocOrientationClassify: false,
    useDocUnwarping: false,
    useChartRecognition: false,
    returnMarkdownImages: extractImages,
    visualize: false,
  };
}

function parseJsonLines(value: string): Record<string, unknown>[] {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    throw new Error("PaddleOCR result download was empty");
  }

  return lines.map((line) => {
    let payload: unknown;
    try {
      payload = JSON.parse(line);
    } catch {
      throw new Error("PaddleOCR result download returned invalid JSONL");
    }
    const record = readRecord(payload, "PaddleOCR result download");
    return readRecord(record.result, "PaddleOCR result download");
  });
}

function expandPageSelection(value: string | undefined): number[] {
  if (!value) {
    return [];
  }

  const pages: number[] = [];
  for (const part of value.split(",")) {
    const [startValue, endValue] = part.split("-");
    const start = Number(startValue);
    const end = Number(endValue ?? startValue);
    for (let page = start; page <= end; page += 1) {
      pages.push(page);
    }
  }
  return pages;
}

function readArray(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`PaddleOCR returned invalid ${label}`);
  }
  return value;
}

function readStringArray(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    !value.every((entry) => typeof entry === "string")
  ) {
    throw new Error("PaddleOCR returned invalid OCR text");
  }
  return value;
}

function readOptionalRecord(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) {
    return {};
  }
  return readRecord(value, "PaddleOCR embedded image metadata");
}

function readRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${label} returned an invalid response`);
  }
  return value;
}

function readRequiredString(value: unknown, label: string): string {
  return readString(value, label, false);
}

function readString(
  value: unknown,
  label: string,
  allowEmpty: boolean,
): string {
  if (typeof value !== "string") {
    throw new Error(`${label} returned an invalid response`);
  }
  const normalized = value.trim();
  if (!normalized && !allowEmpty) {
    throw new Error(`${label} returned an invalid response`);
  }
  return allowEmpty ? value.trim() : normalized;
}

function readHttpsUrl(value: unknown, label: string): URL {
  const raw = readRequiredString(value, label);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${label} returned an invalid URL`);
  }
  if (url.protocol !== "https:") {
    throw new Error(`${label} URL must use HTTPS`);
  }
  return url;
}

async function readBoundedBytes(
  response: Response,
  limit: number,
  operation: string,
): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    throw new Error(`PaddleOCR ${operation} exceeded the size limit`);
  }
  if (!response.body) {
    throw new Error(`PaddleOCR ${operation} response was empty`);
  }

  const chunks: Uint8Array[] = [];
  const reader = response.body.getReader();
  let total = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) {
      break;
    }
    total += result.value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error(`PaddleOCR ${operation} exceeded the size limit`);
    }
    chunks.push(result.value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function hasImageSignature(bytes: Uint8Array, contentType: string): boolean {
  if (contentType === "image/png") {
    return startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
  }
  if (contentType === "image/jpeg") {
    return startsWith(bytes, [255, 216, 255]);
  }
  if (contentType === "image/gif") {
    return (
      startsWith(bytes, [71, 73, 70, 56, 55, 97]) ||
      startsWith(bytes, [71, 73, 70, 56, 57, 97])
    );
  }
  return (
    contentType === "image/webp" &&
    startsWith(bytes, [82, 73, 70, 70]) &&
    bytes[8] === 87 &&
    bytes[9] === 69 &&
    bytes[10] === 66 &&
    bytes[11] === 80
  );
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return (
    bytes.byteLength >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte)
  );
}

function normalizeBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    throw new TypeError("PaddleOCR base URL must be a valid HTTPS URL");
  }
  if (url.protocol !== "https:") {
    throw new TypeError("PaddleOCR base URL must use HTTPS");
  }
  return normalized;
}

function authorizationHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

function readProviderErrorCode(bytes: Uint8Array): number | undefined {
  try {
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(payload) && Number.isSafeInteger(payload.code)
      ? (payload.code as number)
      : undefined;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
