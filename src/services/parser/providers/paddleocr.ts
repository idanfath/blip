import { basename, isAbsolute, posix } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import { defaultPaddleOcrConfig, type PaddleOcrConfig } from "../config.ts";
import type {
  PaddleOcrDocument,
  PaddleOcrModel,
  PaddleOcrProviderRequest,
  ParsedImageAsset,
  ParsedPage,
} from "../types.ts";
import {
  detectImageContentType,
  normalizeContentType,
  readBoundedBytes,
  rewriteMarkdownImageReferences,
  validateParseInputFile,
  validateParsePageSelection,
  type SupportedImageContentType,
} from "../validation.ts";

const paddleOcrModel: PaddleOcrModel = "PaddleOCR-VL-1.6";
const maxUploadBytes = 50 * 1024 * 1024;
const maxApiResponseBytes = 256 * 1024;
const maxJsonlBytes = 64 * 1024 * 1024;
const maxPages = 1000;
const maxParsedImageBytes = 25 * 1024 * 1024;
const maxParsedImagesBytes = 250 * 1024 * 1024;
const maxRedirects = 5;

const extensionByImageType: Record<SupportedImageContentType, string> = {
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const apiCodeMessages = new Map<number, string>([
  [401, "PaddleOCR authentication failed: invalid access token"],
  [500, "PaddleOCR service encountered an internal error"],
  [10001, "PaddleOCR rejected an empty file"],
  [10002, "PaddleOCR rejected an unrecognized file URL"],
  [10003, "PaddleOCR rejected the file because it exceeds the size limit"],
  [10004, "PaddleOCR does not support this file format"],
  [10005, "PaddleOCR could not parse the file content"],
  [
    10006,
    "PaddleOCR rejected the file because its page count exceeds the limit",
  ],
  [10007, "PaddleOCR rejected the model parameter"],
  [10008, "PaddleOCR rejected invalid request parameters"],
  [10009, "PaddleOCR batch task limit exceeded"],
  [10010, "PaddleOCR job submission queue is full; try again later"],
  [11001, "PaddleOCR parse job was not found"],
  [11002, "PaddleOCR parse job has expired"],
  [11003, "PaddleOCR parse job failed"],
  [12001, "PaddleOCR daily page quota was exceeded"],
  [12002, "PaddleOCR rate limit was exceeded; try again later"],
]);

const httpStatusMessages = new Map<number, string>([
  [401, "PaddleOCR authentication failed: invalid access token"],
  [403, "PaddleOCR authentication failed: forbidden or invalid token"],
  [413, "PaddleOCR rejected the request because the payload is too large"],
  [422, "PaddleOCR rejected invalid request parameters"],
  [429, "PaddleOCR rate limit or daily page quota was exceeded"],
  [500, "PaddleOCR service encountered an internal error"],
  [503, "PaddleOCR service is temporarily unavailable; try again later"],
  [504, "PaddleOCR gateway timed out; try again later"],
]);

type SleepFunction = (
  milliseconds: number,
  signal?: AbortSignal,
) => Promise<void>;

type PaddleOcrDependencies = {
  fetchFn: FetchFunction;
  sleep: SleepFunction;
};

type RawParsedPage = {
  pageNumber: number;
  markdownText: string;
  imageEntries: Array<[string, URL]>;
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
    const rawPages = parseJsonlPages(jsonlDownload.bytes, extractImages);
    const { pages: normalizedPages, images } = await this.materializePages(
      rawPages,
      extractImages,
      deadline,
      request.signal,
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

  private async materializePages(
    rawPages: readonly RawParsedPage[],
    extractImages: boolean,
    deadline: number,
    signal: AbortSignal | undefined,
  ): Promise<{ pages: ParsedPage[]; images?: ParsedImageAsset[] }> {
    if (!extractImages) {
      return {
        pages: rawPages.map((page) =>
          toParsedPage(page.pageNumber, page.markdownText),
        ),
      };
    }

    const images: ParsedImageAsset[] = [];
    const usedFilenames = new Set<string>();
    const pages: ParsedPage[] = [];
    let totalImageBytes = 0;

    for (const rawPage of rawPages) {
      const exactMap = new Map<string, string>();
      const normalizedMap = new Map<string, string>();

      for (
        let pageImageIndex = 0;
        pageImageIndex < rawPage.imageEntries.length;
        pageImageIndex += 1
      ) {
        const [rawKey, imageUrl] = rawPage.imageEntries[pageImageIndex]!;
        const remainingImageBudget = maxParsedImagesBytes - totalImageBytes;
        if (remainingImageBudget <= 0) {
          throw new Error(
            "PaddleOCR embedded images exceed the total size limit",
          );
        }

        const downloaded = await this.fetchRemoteBytes(
          imageUrl,
          Math.min(maxParsedImageBytes, remainingImageBudget),
          "PaddleOCR embedded image download",
          deadline,
          signal,
        );
        const contentType = validateImagePayload(
          downloaded.bytes,
          downloaded.contentType,
        );

        totalImageBytes += downloaded.bytes.byteLength;
        if (totalImageBytes > maxParsedImagesBytes) {
          throw new Error(
            "PaddleOCR embedded images exceed the total size limit",
          );
        }

        const filename = allocateImageFilename(
          rawKey,
          rawPage.pageNumber,
          pageImageIndex,
          extensionByImageType[contentType],
          usedFilenames,
        );

        images.push({
          index: images.length,
          filename,
          contentType,
          sizeBytes: downloaded.bytes.byteLength,
          image: new Blob([downloaded.bytes], { type: contentType }),
        });

        exactMap.set(rawKey, filename);
        const normalizedKey = normalizeMarkdownImageKey(rawKey);
        if (!normalizedMap.has(normalizedKey)) {
          normalizedMap.set(normalizedKey, filename);
        }
      }

      const rewrittenMarkdown = rewritePageMarkdownImages(
        rawPage.markdownText,
        exactMap,
        normalizedMap,
      );
      pages.push(toParsedPage(rawPage.pageNumber, rewrittenMarkdown));
    }

    return { pages, images };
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
    const { payload, validJson } = tryParseJson(bytes);

    if (
      validJson &&
      isRecord(payload) &&
      typeof payload.code === "number" &&
      Number.isSafeInteger(payload.code) &&
      payload.code !== 0
    ) {
      throw new Error(
        apiCodeMessages.get(payload.code) ??
          `PaddleOCR ${operation} failed (code ${payload.code})`,
      );
    }

    if (!response.ok) {
      throw new Error(
        httpStatusMessages.get(response.status) ??
          `PaddleOCR ${operation} failed with status ${response.status}`,
      );
    }

    if (!validJson) {
      throw new Error(`PaddleOCR ${operation} returned invalid JSON`);
    }

    if (!isRecord(payload) || ("code" in payload && payload.code !== 0)) {
      throw new Error(`PaddleOCR ${operation} returned an invalid response`);
    }

    return payload;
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

function parseJsonlPages(
  bytes: Uint8Array,
  extractImages: boolean,
): RawParsedPage[] {
  if (bytes.byteLength === 0) {
    throw new Error("PaddleOCR returned empty parsing results");
  }

  const text = new TextDecoder().decode(bytes);
  const rawPages: RawParsedPage[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error("PaddleOCR returned invalid result JSON");
    }

    if (
      !isRecord(parsed) ||
      !isRecord(parsed.result) ||
      !Array.isArray(parsed.result.layoutParsingResults)
    ) {
      throw new Error("PaddleOCR returned an invalid result payload");
    }

    for (const entry of parsed.result.layoutParsingResults) {
      if (rawPages.length >= maxPages) {
        throw new Error("PaddleOCR result exceeds the page limit");
      }

      if (!isRecord(entry) || !isRecord(entry.markdown)) {
        throw new Error("PaddleOCR returned an invalid layout parsing result");
      }

      if (typeof entry.markdown.text !== "string") {
        throw new Error("PaddleOCR returned an invalid page markdown payload");
      }

      const imageEntries = extractImages
        ? readPageImageEntries(entry.markdown.images)
        : [];

      rawPages.push({
        pageNumber: rawPages.length + 1,
        markdownText: entry.markdown.text,
        imageEntries,
      });
    }
  }

  if (rawPages.length === 0) {
    throw new Error("PaddleOCR completed without parsed pages");
  }

  return rawPages;
}

function readPageImageEntries(value: unknown): Array<[string, URL]> {
  if (value === undefined || value === null) {
    return [];
  }

  if (!isRecord(value)) {
    throw new Error("PaddleOCR returned invalid markdown image metadata");
  }

  const entries: Array<[string, URL]> = [];

  for (const [rawKey, rawUrl] of Object.entries(value)) {
    validateMarkdownImageKey(rawKey);

    if (typeof rawUrl !== "string") {
      throw new Error("PaddleOCR returned an invalid embedded image URL");
    }

    entries.push([
      rawKey,
      assertSafeRemoteHttpsUrl(rawUrl, "PaddleOCR embedded image URL"),
    ]);
  }

  return entries;
}

function validateMarkdownImageKey(rawKey: string): void {
  const candidates = [rawKey];
  const decoded = safeDecodeUriComponent(rawKey);
  if (decoded !== rawKey) {
    candidates.push(decoded);
  }

  for (const candidate of candidates) {
    if (
      !candidate.trim() ||
      candidate.includes("\0") ||
      candidate.includes("\\") ||
      candidate.startsWith("/") ||
      isAbsolute(candidate) ||
      /^[A-Za-z]:/.test(candidate) ||
      candidate.split("/").some((segment) => segment === "..")
    ) {
      throw new Error("PaddleOCR returned an unsafe embedded image path");
    }
  }
}

function validateImagePayload(
  bytes: Uint8Array,
  responseContentType: string | undefined,
): SupportedImageContentType {
  const detected = detectImageContentType(bytes);

  if (!detected) {
    throw new Error("PaddleOCR embedded image content was invalid");
  }

  if (
    responseContentType === undefined ||
    responseContentType === "application/octet-stream" ||
    responseContentType === "binary/octet-stream"
  ) {
    return detected;
  }

  if (!responseContentType.startsWith("image/")) {
    throw new Error(
      "PaddleOCR embedded image returned an unsupported content type",
    );
  }

  const normalizedMime =
    responseContentType === "image/jpg" ? "image/jpeg" : responseContentType;

  if (normalizedMime !== detected) {
    throw new Error(
      "PaddleOCR embedded image content type did not match image data",
    );
  }

  return detected;
}

function allocateImageFilename(
  rawKey: string,
  pageNumber: number,
  pageImageIndex: number,
  extension: string,
  usedFilenames: Set<string>,
): string {
  const base = posix.basename(rawKey);
  const rawExtension = posix.extname(base);
  const rawStem = rawExtension ? base.slice(0, -rawExtension.length) : base;
  const sanitizedStem =
    rawStem
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .replace(/^[^A-Za-z0-9]+/, "")
      .replace(/[_.-]+$/, "") || "image";
  const maxStemLength = 255 - extension.length;
  const formatCandidate = (stem: string) => {
    const truncated = stem.slice(0, maxStemLength) || "image";
    return `${truncated}${extension}`;
  };

  let candidate = formatCandidate(sanitizedStem);

  if (usedFilenames.has(candidate)) {
    candidate = formatCandidate(
      `p${pageNumber}_${pageImageIndex}_${sanitizedStem}`,
    );
  }

  let collisionIndex = 2;
  while (usedFilenames.has(candidate)) {
    candidate = formatCandidate(
      `p${pageNumber}_${pageImageIndex}_${collisionIndex}_${sanitizedStem}`,
    );
    collisionIndex += 1;
  }

  usedFilenames.add(candidate);
  return candidate;
}

function rewritePageMarkdownImages(
  markdown: string,
  exactMap: ReadonlyMap<string, string>,
  normalizedMap: ReadonlyMap<string, string>,
): string {
  if (exactMap.size === 0) {
    return markdown;
  }

  return rewriteMarkdownImageReferences(markdown, (rawDestination) => {
    const unwrapped = unwrapDestination(rawDestination.trim());
    const destination =
      exactMap.get(unwrapped) ??
      normalizedMap.get(normalizeMarkdownImageKey(unwrapped));
    return destination ? { destination } : undefined;
  });
}

function unwrapDestination(value: string): string {
  return value.startsWith("<") && value.endsWith(">")
    ? value.slice(1, -1)
    : value;
}

function normalizeMarkdownImageKey(value: string): string {
  const unwrapped = unwrapDestination(value.trim());
  const withoutQueryOrFragment = unwrapped.split(/[?#]/, 1)[0] ?? "";
  const stripped = withoutQueryOrFragment.replace(/^(?:\.\/)+/, "");
  return safeDecodeUriComponent(stripped).replace(/^(?:\.\/)+/, "");
}

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function toParsedPage(pageNumber: number, rawMarkdown: string): ParsedPage {
  const trimmed = rawMarkdown.trim();

  if (!trimmed) {
    return { pageNumber };
  }

  return {
    pageNumber,
    markdown: trimmed,
    text: trimmed,
  };
}

function resolveSafeRedirectUrl(
  location: string,
  currentUrl: URL,
  label: string,
): URL {
  let next: URL;

  try {
    next = new URL(location, currentUrl);
  } catch {
    throw new Error(`${label} returned an invalid redirect URL`);
  }

  return assertSafeRemoteHttpsUrl(next.toString(), label);
}

function assertSafeRemoteHttpsUrl(rawUrl: string, label: string): URL {
  const trimmed = rawUrl.trim();
  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`${label} is invalid`);
  }

  if (url.protocol !== "https:") {
    throw new Error(`${label} must use HTTPS`);
  }

  if (url.username || url.password) {
    throw new Error(`${label} must not include credentials`);
  }

  const host = url.hostname.toLowerCase().replace(/\.+$/, "");

  if (!host || isBlockedHostname(host)) {
    throw new Error(`${label} must target a public host`);
  }

  return url;
}

function isBlockedHostname(host: string): boolean {
  const unbracketed =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

  if (
    unbracketed === "localhost" ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal")
  ) {
    return true;
  }

  const ipv4 = parseIpv4(unbracketed);
  if (ipv4 !== undefined) {
    return isBlockedIpv4(ipv4);
  }

  if (unbracketed.includes(":")) {
    const ipv6 = parseIpv6(unbracketed);
    return ipv6 === undefined || isBlockedIpv6(ipv6);
  }

  return false;
}

function parseIpv4(host: string): [number, number, number, number] | undefined {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) {
    return undefined;
  }

  const rawOctets = [match[1]!, match[2]!, match[3]!, match[4]!] as const;
  if (rawOctets.some((part) => part.length > 1 && part.startsWith("0"))) {
    return undefined;
  }

  const octets = rawOctets.map(Number) as [number, number, number, number];
  if (octets.some((octet) => octet < 0 || octet > 255)) {
    return undefined;
  }

  return octets;
}

function isBlockedIpv4([a, b]: [number, number, number, number]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function parseIpv6(host: string): number[] | undefined {
  const percentIndex = host.indexOf("%");
  if (percentIndex !== -1) {
    return undefined;
  }

  const doubleColonParts = host.split("::");
  if (doubleColonParts.length > 2) {
    return undefined;
  }

  const left = doubleColonParts[0] ? doubleColonParts[0].split(":") : [];
  const right = doubleColonParts[1] ? doubleColonParts[1].split(":") : [];

  const expandPart = (segments: string[], allowTrailingIpv4: boolean) => {
    const groups: number[] = [];

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]!;
      if (
        allowTrailingIpv4 &&
        index === segments.length - 1 &&
        segment.includes(".")
      ) {
        const ipv4 = parseIpv4(segment);
        if (!ipv4) {
          return undefined;
        }
        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
        continue;
      }

      if (!/^[0-9a-f]{1,4}$/i.test(segment)) {
        return undefined;
      }

      groups.push(Number.parseInt(segment, 16));
    }

    return groups;
  };

  const hasCompression = doubleColonParts.length === 2;
  const leftGroups = expandPart(left, !hasCompression);
  const rightGroups = expandPart(right, hasCompression);

  if (!leftGroups || !rightGroups) {
    return undefined;
  }

  if (!hasCompression) {
    return leftGroups.length === 8 ? leftGroups : undefined;
  }

  const missingGroups = 8 - (leftGroups.length + rightGroups.length);
  if (missingGroups < 1) {
    return undefined;
  }

  return [
    ...leftGroups,
    ...new Array<number>(missingGroups).fill(0),
    ...rightGroups,
  ];
}

function isBlockedIpv6(groups: readonly number[]): boolean {
  const [h0, h1, h2, h3, h4, h5] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const allZeroPrefix =
    h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;

  if (allZeroPrefix && (h5 === 0 || h5 === 0xffff)) {
    return true;
  }

  if (h0 === 0x0064 && h1 === 0xff9b) {
    const isWellKnownNat64 = h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;
    const isLocalNat64 = h2 === 0x0001;
    if (isWellKnownNat64 || isLocalNat64) {
      return true;
    }
  }

  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) {
    return true;
  }

  if (h0 === 0x2001 && h1 === 0x0db8) {
    return true;
  }

  return (
    (h0 & 0xfe00) === 0xfc00 ||
    (h0 & 0xffc0) === 0xfe80 ||
    (h0 & 0xffc0) === 0xfec0 ||
    (h0 & 0xff00) === 0xff00
  );
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("PaddleOCR base URL must not be empty");
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new TypeError("PaddleOCR base URL must be a valid HTTPS URL");
  }

  if (url.protocol !== "https:") {
    throw new TypeError("PaddleOCR base URL must use HTTPS");
  }

  if (!url.hostname) {
    throw new TypeError("PaddleOCR base URL must include a host");
  }

  if (url.username || url.password) {
    throw new TypeError("PaddleOCR base URL must not include credentials");
  }

  if (
    url.search ||
    url.hash ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    throw new TypeError(
      "PaddleOCR base URL must not include query parameters or a fragment",
    );
  }

  const pathname = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
  return `${url.origin}${pathname}`;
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

function readSafeJobId(data: Record<string, unknown>): string {
  const raw = data.jobId;

  if (typeof raw !== "string") {
    throw new Error("PaddleOCR job submission returned an invalid job ID");
  }

  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed !== raw ||
    trimmed === "." ||
    trimmed === ".." ||
    /\s/.test(trimmed) ||
    /[\\/?#]/.test(trimmed)
  ) {
    throw new Error("PaddleOCR job submission returned an invalid job ID");
  }

  return trimmed;
}

function readRequiredRecord(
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
  const candidate = value[key];

  if (typeof candidate !== "string" || !candidate.trim()) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate.trim();
}

function tryParseJson(bytes: Uint8Array): {
  payload: unknown;
  validJson: boolean;
} {
  if (bytes.byteLength === 0) {
    return { payload: undefined, validJson: false };
  }

  try {
    return {
      payload: JSON.parse(new TextDecoder().decode(bytes)),
      validJson: true,
    };
  } catch {
    return { payload: undefined, validJson: false };
  }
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
