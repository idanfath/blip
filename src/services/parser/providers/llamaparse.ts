import { stat } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import { defaultLlamaParseConfig, type LlamaParseConfig } from "../config.ts";
import {
  llamaParseTiers,
  type LlamaParseTier,
  type ParseDocumentRequest,
  type ParsedBoundingBox,
  type ParsedDocument,
  type ParsedImageAsset,
  type ParsedItem,
  type ParsedItemType,
  type ParsedPage,
  type ParsedTableCell,
} from "../types.ts";

const fastParseExpansions = ["text", "metadata"] as const;
const richParseExpansions = ["markdown", "text", "items", "metadata"] as const;
const maxParsedImageBytes = 25 * 1024 * 1024;
const maxParsedImagesBytes = 250 * 1024 * 1024;
const parsedImageExtensions = new Map<string, ReadonlySet<string>>([
  ["image/gif", new Set([".gif"])],
  ["image/jpeg", new Set([".jpeg", ".jpg"])],
  ["image/png", new Set([".png"])],
  ["image/webp", new Set([".webp"])],
]);
const knownItemTypes = new Set<ParsedItemType>([
  "code",
  "footer",
  "header",
  "heading",
  "image",
  "link",
  "list",
  "table",
  "text",
]);

type LlamaParseDependencies = {
  fetchFn: FetchFunction;
  sleep: (milliseconds: number) => Promise<void>;
};

type ParsedImageDownload = Omit<ParsedImageAsset, "image" | "sizeBytes"> & {
  expectedSizeBytes?: number;
  url: URL;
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

  async parse(request: ParseDocumentRequest): Promise<ParsedDocument> {
    const startedAt = performance.now();
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Llama Cloud API key is not configured");
    }

    const inputPath = await validateInputFile(request.inputPath);
    const tier = validateTier(request.tier ?? this.config.defaultTier);
    const version = validateVersion(
      request.version ?? this.config.defaultVersion,
    );
    const pages = validatePageSelection(request.pages);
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
      ? await this.downloadImages(payload, request.signal)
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

  private async downloadImages(
    payload: Record<string, unknown>,
    signal: AbortSignal | undefined,
  ): Promise<ParsedImageAsset[]> {
    const downloads = readImageDownloads(payload);
    const images: ParsedImageAsset[] = [];
    let totalBytes = 0;

    for (const download of downloads) {
      const image = await this.downloadImage(download, signal);
      totalBytes += image.sizeBytes;

      if (totalBytes > maxParsedImagesBytes) {
        throw new Error(
          "LlamaParse embedded images exceed the total size limit",
        );
      }

      images.push(image);
    }

    return images;
  }

  private async downloadImage(
    download: ParsedImageDownload,
    signal: AbortSignal | undefined,
  ): Promise<ParsedImageAsset> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        download.url,
        { signal },
        this.config.requestTimeoutMs,
        this.dependencies.fetchFn,
      );
    } catch (error) {
      if (signal?.aborted) {
        throw new Error("LlamaParse embedded image download was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("LlamaParse embedded image download timed out");
      }

      throw new Error("LlamaParse embedded image download failed");
    }

    if (!response.ok) {
      throw new Error(
        `LlamaParse embedded image download failed with status ${response.status}`,
      );
    }

    const responseContentType = normalizeContentType(
      response.headers.get("content-type"),
    );

    if (
      responseContentType !== undefined &&
      responseContentType !== download.contentType
    ) {
      throw new Error("LlamaParse embedded image content type did not match");
    }

    const bytes = await readBoundedImageBytes(response, maxParsedImageBytes);

    if (
      download.expectedSizeBytes !== undefined &&
      bytes.byteLength !== download.expectedSizeBytes
    ) {
      throw new Error("LlamaParse embedded image size did not match");
    }

    if (!hasImageSignature(bytes, download.contentType)) {
      throw new Error("LlamaParse embedded image content was invalid");
    }

    return {
      index: download.index,
      filename: download.filename,
      contentType: download.contentType,
      sizeBytes: bytes.byteLength,
      image: new Blob([bytes], { type: download.contentType }),
    };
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

async function validateInputFile(value: string): Promise<string> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("parse input path must not be empty");
  }

  const inputPath = resolve(trimmed);
  let metadata;

  try {
    metadata = await stat(inputPath);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      throw new Error(`parse input file not found: ${inputPath}`);
    }
    throw error;
  }

  if (!metadata.isFile() || metadata.size <= 0) {
    throw new TypeError(`parse input must be a non-empty file: ${inputPath}`);
  }

  return inputPath;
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

function validatePageSelection(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("parse page selection must not be empty");
  }

  const parts = normalized.split(",");

  for (const part of parts) {
    const match = part.match(/^(\d+)(?:-(\d+))?$/);

    if (!match) {
      throw new TypeError("parse pages must use values like 1,3,5-8");
    }

    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);

    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 1 ||
      end < start
    ) {
      throw new TypeError("parse pages must use positive ascending ranges");
    }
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

function normalizeParseResult(
  payload: Record<string, unknown>,
  inputPath: string,
  jobId: string,
  requestedTier: LlamaParseTier,
  requestedVersion: string,
  images: ParsedImageAsset[] | undefined,
  durationMs: number,
): ParsedDocument {
  const job = readRecord(payload, "job", "LlamaParse parse result");
  const tier = readOptionalString(job.tier);
  const version = readOptionalString(job.version);
  const pages = new Map<number, ParsedPage>();

  readMarkdownPages(payload.markdown, pages);
  readTextPages(payload.text, pages);
  readStructuredPages(payload.items, pages);
  readMetadataPages(payload.metadata, pages);

  const normalizedPages = [...pages.values()].sort(
    (left, right) => left.pageNumber - right.pageNumber,
  );

  if (normalizedPages.length === 0) {
    throw new Error("LlamaParse completed without parsed pages");
  }

  return {
    provider: "llamaparse",
    inputPath,
    jobId,
    tier: isLlamaParseTier(tier) ? tier : requestedTier,
    version: version ?? requestedVersion,
    pages: normalizedPages,
    markdown: normalizedPages
      .map((page) => page.markdown)
      .filter((value): value is string => value !== undefined)
      .join("\n\n"),
    text: normalizedPages
      .map((page) => page.text)
      .filter((value): value is string => value !== undefined)
      .join("\n\n"),
    ...(images !== undefined ? { images } : {}),
    durationMs,
  };
}

function readImageDownloads(
  payload: Record<string, unknown>,
): ParsedImageDownload[] {
  const metadata = payload.images_content_metadata;

  if (metadata === undefined) {
    return [];
  }

  if (!isRecord(metadata) || !Array.isArray(metadata.images)) {
    throw new Error("LlamaParse returned invalid embedded image metadata");
  }

  const indexes = new Set<number>();
  const filenames = new Set<string>();

  return metadata.images.map((value) => {
    if (!isRecord(value)) {
      throw new Error("LlamaParse returned invalid embedded image metadata");
    }

    const index = readNonNegativeInteger(value.index);
    const filename = readOptionalString(value.filename);
    const contentType = normalizeContentType(value.content_type);
    const sizeBytes =
      value.size_bytes === undefined || value.size_bytes === null
        ? 0
        : readNonNegativeInteger(value.size_bytes);
    const presignedUrl = readOptionalString(value.presigned_url);

    if (
      index === undefined ||
      filename === undefined ||
      contentType === undefined ||
      sizeBytes === undefined ||
      presignedUrl === undefined
    ) {
      throw new Error("LlamaParse returned invalid embedded image metadata");
    }

    if (
      filename !== basename(filename) ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/.test(filename)
    ) {
      throw new Error("LlamaParse returned an unsafe embedded image filename");
    }

    const extensions = parsedImageExtensions.get(contentType);
    if (!extensions?.has(extname(filename).toLowerCase())) {
      throw new Error("LlamaParse returned an unsupported embedded image type");
    }

    if (sizeBytes > maxParsedImageBytes) {
      throw new Error("LlamaParse embedded image exceeds the size limit");
    }

    if (indexes.has(index) || filenames.has(filename)) {
      throw new Error("LlamaParse returned duplicate embedded image metadata");
    }

    let url: URL;
    try {
      url = new URL(presignedUrl);
    } catch {
      throw new Error("LlamaParse returned an invalid embedded image URL");
    }

    if (url.protocol !== "https:") {
      throw new Error("LlamaParse embedded image URL must use HTTPS");
    }

    indexes.add(index);
    filenames.add(filename);

    return {
      index,
      filename,
      contentType,
      ...(sizeBytes > 0 ? { expectedSizeBytes: sizeBytes } : {}),
      url,
    };
  });
}

function normalizeContentType(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.split(";", 1)[0]?.trim().toLowerCase();
  return normalized || undefined;
}

async function readBoundedImageBytes(
  response: Response,
  limit: number,
): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get("content-length"));

  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    throw new Error("LlamaParse embedded image exceeds the size limit");
  }

  if (!response.body) {
    throw new Error("LlamaParse embedded image response was empty");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const result = await reader.read();

    if (result.done) {
      break;
    }

    totalBytes += result.value.byteLength;

    if (totalBytes > limit) {
      await reader.cancel();
      throw new Error("LlamaParse embedded image exceeds the size limit");
    }

    chunks.push(result.value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}

function hasImageSignature(bytes: Uint8Array, contentType: string): boolean {
  if (contentType === "image/png") {
    return startsWithBytes(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
  }

  if (contentType === "image/jpeg") {
    return startsWithBytes(bytes, [255, 216, 255]);
  }

  if (contentType === "image/gif") {
    return (
      startsWithBytes(bytes, [71, 73, 70, 56, 55, 97]) ||
      startsWithBytes(bytes, [71, 73, 70, 56, 57, 97])
    );
  }

  return (
    contentType === "image/webp" &&
    startsWithBytes(bytes, [82, 73, 70, 70]) &&
    bytes[8] === 87 &&
    bytes[9] === 69 &&
    bytes[10] === 66 &&
    bytes[11] === 80
  );
}

function startsWithBytes(bytes: Uint8Array, signature: number[]): boolean {
  return (
    bytes.byteLength >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte)
  );
}

function readMarkdownPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);

    if (entry.success === false) {
      page.error ??= "markdown parsing failed";
      continue;
    }

    const markdown = readOptionalString(entry.markdown);
    if (markdown !== undefined) {
      page.markdown = markdown;
    }
  }
}

function readTextPages(value: unknown, pages: Map<number, ParsedPage>): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);
    const text = readOptionalString(entry.text, true);

    if (text !== undefined) {
      page.text = text;
    }
  }
}

function readStructuredPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);

    if (entry.success === false) {
      page.error ??= "structured parsing failed";
      continue;
    }

    const width = readPositiveNumber(entry.page_width);
    const height = readPositiveNumber(entry.page_height);

    if (width !== undefined) {
      page.width = width;
    }
    if (height !== undefined) {
      page.height = height;
    }
    if (Array.isArray(entry.items)) {
      page.items = entry.items
        .map((item) => readParsedItem(item, 0))
        .filter((item): item is ParsedItem => item !== undefined);
    }
  }
}

function readMetadataPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);
    const printedPageNumber = readOptionalString(entry.printed_page_number);
    const confidence = readUnitNumber(entry.confidence);
    const orientation = readFiniteNumber(entry.original_orientation_angle);

    if (printedPageNumber !== undefined) {
      page.printedPageNumber = printedPageNumber;
    }
    if (confidence !== undefined) {
      page.confidence = confidence;
    }
    if (orientation !== undefined) {
      page.originalOrientationDegrees = orientation;
    }
  }
}

function readResultPages(value: unknown): Record<string, unknown>[] {
  if (!isRecord(value) || !Array.isArray(value.pages)) {
    return [];
  }

  return value.pages.filter(isRecord);
}

function readPageNumber(value: Record<string, unknown>): number {
  const pageNumber = value.page_number;

  if (!Number.isSafeInteger(pageNumber) || (pageNumber as number) < 1) {
    throw new Error("LlamaParse returned an invalid page number");
  }

  return pageNumber as number;
}

function getPage(
  pages: Map<number, ParsedPage>,
  pageNumber: number,
): ParsedPage {
  const existing = pages.get(pageNumber);

  if (existing) {
    return existing;
  }

  const page: ParsedPage = { pageNumber };
  pages.set(pageNumber, page);
  return page;
}

function readParsedItem(value: unknown, depth: number): ParsedItem | undefined {
  if (!isRecord(value) || depth > 8) {
    return undefined;
  }

  const sourceType = readOptionalString(value.type);
  const type =
    sourceType && knownItemTypes.has(sourceType as ParsedItemType)
      ? (sourceType as ParsedItemType)
      : "unknown";
  const text = readOptionalString(value.value, true);
  const markdown = readOptionalString(value.md, true);
  const boundingBoxes = readBoundingBoxes(value.bbox);
  const nestedItems = Array.isArray(value.items)
    ? value.items
        .map((item) => readParsedItem(item, depth + 1))
        .filter((item): item is ParsedItem => item !== undefined)
    : undefined;
  const headingLevel = readPositiveInteger(value.level);
  const ordered =
    typeof value.ordered === "boolean" ? value.ordered : undefined;
  const url = readOptionalString(value.url);
  const caption = readOptionalString(value.caption, true);
  const rows = readRows(value.rows);
  const html = readOptionalString(value.html, true);
  const csv = readOptionalString(value.csv, true);

  return {
    type,
    ...(type === "unknown" && sourceType ? { sourceType } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(markdown !== undefined ? { markdown } : {}),
    ...(boundingBoxes ? { boundingBoxes } : {}),
    ...(nestedItems && nestedItems.length > 0 ? { items: nestedItems } : {}),
    ...(headingLevel !== undefined ? { headingLevel } : {}),
    ...(ordered !== undefined ? { ordered } : {}),
    ...(url !== undefined ? { url } : {}),
    ...(caption !== undefined ? { caption } : {}),
    ...(rows ? { rows } : {}),
    ...(html !== undefined ? { html } : {}),
    ...(csv !== undefined ? { csv } : {}),
  };
}

function readBoundingBoxes(value: unknown): ParsedBoundingBox[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const boxes = value.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const x = readFiniteNumber(entry.x);
    const y = readFiniteNumber(entry.y);
    const width = readPositiveNumber(entry.w);
    const height = readPositiveNumber(entry.h);

    if (
      x === undefined ||
      y === undefined ||
      width === undefined ||
      height === undefined
    ) {
      return [];
    }

    const confidence = readUnitNumber(entry.confidence);
    const rotation = readFiniteNumber(entry.r);
    const label = readOptionalString(entry.label);

    return [
      {
        x,
        y,
        width,
        height,
        ...(confidence !== undefined ? { confidence } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
        ...(label !== undefined ? { label } : {}),
      },
    ];
  });

  return boxes.length > 0 ? boxes : undefined;
}

function readRows(value: unknown): ParsedTableCell[][] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const rows: ParsedTableCell[][] = [];

  for (const row of value) {
    if (!Array.isArray(row)) {
      return undefined;
    }

    const cells: ParsedTableCell[] = [];
    for (const cell of row) {
      if (
        cell === null ||
        typeof cell === "string" ||
        typeof cell === "number"
      ) {
        cells.push(cell);
      } else {
        return undefined;
      }
    }
    rows.push(cells);
  }

  return rows;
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

function readRecord(
  value: Record<string, unknown>,
  key: string,
  label: string,
): Record<string, unknown> {
  const candidate = value[key];

  if (!isRecord(candidate)) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate;
}

function readRequiredString(
  value: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const candidate = readOptionalString(value[key]);

  if (!candidate) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate;
}

function readOptionalString(
  value: unknown,
  allowEmpty = false,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.trim();
  return normalized || (allowEmpty ? "" : undefined);
}

function readPositiveInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) > 0
    ? (value as number)
    : undefined;
}

function readNonNegativeInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
}

function readFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readPositiveNumber(value: unknown): number | undefined {
  const number = readFiniteNumber(value);
  return number !== undefined && number > 0 ? number : undefined;
}

function readUnitNumber(value: unknown): number | undefined {
  const number = readFiniteNumber(value);
  return number !== undefined && number >= 0 && number <= 1
    ? number
    : undefined;
}

function isLlamaParseTier(value: string | undefined): value is LlamaParseTier {
  return (
    value !== undefined && llamaParseTiers.includes(value as LlamaParseTier)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
