import { isAbsolute, posix } from "node:path";

import type { ParsedImageAsset, ParsedPage } from "../types.ts";
import {
  detectImageContentType,
  rewriteMarkdownImageReferences,
  type SupportedImageContentType,
} from "../validation.ts";
import { isRecord } from "./paddleocr-json.ts";
import { assertSafeRemoteHttpsUrl } from "./paddleocr-urls.ts";

const maxPages = 1000;
const maxParsedImageBytes = 25 * 1024 * 1024;
const maxParsedImagesBytes = 250 * 1024 * 1024;

const extensionByImageType: Record<SupportedImageContentType, string> = {
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

type RawParsedPage = {
  pageNumber: number;
  markdownText: string;
  imageEntries: Array<[string, URL]>;
};

export async function materializePages(
  bytes: Uint8Array,
  extractImages: boolean,
  downloadImage: (
    url: URL,
    limit: number,
  ) => Promise<{ bytes: Uint8Array; contentType?: string }>,
): Promise<{ pages: ParsedPage[]; images?: ParsedImageAsset[] }> {
  const rawPages = parseJsonlPages(bytes, extractImages);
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

    for (const [
      pageImageIndex,
      [rawKey, imageUrl],
    ] of rawPage.imageEntries.entries()) {
      const remainingImageBudget = maxParsedImagesBytes - totalImageBytes;
      if (remainingImageBudget <= 0) {
        throw new Error(
          "PaddleOCR embedded images exceed the total size limit",
        );
      }

      const downloaded = await downloadImage(
        imageUrl,
        Math.min(maxParsedImageBytes, remainingImageBudget),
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
