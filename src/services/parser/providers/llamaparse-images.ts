import { basename, extname } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { ParsedImageAsset } from "../types.ts";
import {
  hasImageSignature,
  normalizeContentType,
  readBoundedBytes,
} from "../validation.ts";
import {
  isRecord,
  readNonNegativeInteger,
  readOptionalString,
} from "./llamaparse-readers.ts";

const maxParsedImageBytes = 25 * 1024 * 1024;
const maxParsedImagesBytes = 250 * 1024 * 1024;
const parsedImageExtensions = new Map<string, ReadonlySet<string>>([
  ["image/gif", new Set([".gif"])],
  ["image/jpeg", new Set([".jpeg", ".jpg"])],
  ["image/png", new Set([".png"])],
  ["image/webp", new Set([".webp"])],
]);

type ParsedImageDownload = Omit<ParsedImageAsset, "image" | "sizeBytes"> & {
  expectedSizeBytes?: number;
  url: URL;
};

export async function downloadImages(
  payload: Record<string, unknown>,
  requestTimeoutMs: number,
  fetchFn: FetchFunction,
  signal: AbortSignal | undefined,
): Promise<ParsedImageAsset[]> {
  const downloads = readImageDownloads(payload);
  const images: ParsedImageAsset[] = [];
  let totalBytes = 0;

  for (const download of downloads) {
    const image = await downloadImage(
      download,
      requestTimeoutMs,
      fetchFn,
      signal,
    );
    totalBytes += image.sizeBytes;

    if (totalBytes > maxParsedImagesBytes) {
      throw new Error("LlamaParse embedded images exceed the total size limit");
    }

    images.push(image);
  }

  return images;
}

async function downloadImage(
  download: ParsedImageDownload,
  requestTimeoutMs: number,
  fetchFn: FetchFunction,
  signal: AbortSignal | undefined,
): Promise<ParsedImageAsset> {
  let response: Response;

  try {
    response = await fetchWithTimeout(
      download.url,
      { signal },
      requestTimeoutMs,
      fetchFn,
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

  const bytes = await readBoundedBytes(
    response,
    maxParsedImageBytes,
    "LlamaParse embedded image",
  );

  if (bytes.byteLength === 0) {
    throw new Error("LlamaParse embedded image response was empty");
  }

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
