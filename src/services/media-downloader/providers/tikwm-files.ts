import { type FileHandle, mkdir, open, rm } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";

import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import type { TikwmDownloadItem } from "./tikwm-media.ts";
import type { TikwmMetadata } from "../types.ts";

const extensionByContentType = {
  "audio/mp4": ".m4a",
  "audio/mpeg": ".mp3",
  "image/heic": ".heic",
  "image/heif": ".heic",
  "image/jpg": ".jpg",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
} as const;

const maxMediaBytes = 1024 * 1024 * 1024;

export function extensionForDownload(
  media: TikwmDownloadItem,
  contentTypeHeader: string | null,
): string {
  const contentType = contentTypeHeader?.split(";", 1)[0]?.trim().toLowerCase();
  if (!contentType || contentType === "application/octet-stream") {
    return (
      extensionFromUrl(media.url, media.type) ?? fallbackExtension(media.type)
    );
  }

  const known =
    extensionByContentType[contentType as keyof typeof extensionByContentType];
  if (known && extensionMatchesMedia(media.type, contentType)) {
    return known;
  }

  throw new Error(
    `TikWM ${media.type} download returned unsupported content type: ${contentType}`,
  );
}

function extensionMatchesMedia(
  type: TikwmDownloadItem["type"],
  contentType: string,
): boolean {
  if (type === "video") return contentType.startsWith("video/");
  if (type === "image") return contentType.startsWith("image/");
  return contentType.startsWith("audio/");
}

function fallbackExtension(type: TikwmDownloadItem["type"]): string {
  if (type === "video") return ".mp4";
  if (type === "image") return ".jpg";
  return ".m4a";
}

export function fileNameForDownload(
  media: TikwmDownloadItem,
  postId: string,
  extension: string,
): string {
  const stem = `tiktok-${sanitizeStem(postId, "media")}`;
  if (media.type === "image") return `${stem}-${media.index}${extension}`;
  if (media.type === "music") return `${stem}-music${extension}`;
  if (media.quality === "watermarked") return `${stem}-watermarked${extension}`;
  if (media.quality === "standard") return `${stem}-standard${extension}`;
  return `${stem}${extension}`;
}

function extensionFromUrl(
  value: string,
  type: TikwmDownloadItem["type"],
): string | undefined {
  try {
    const extension = extname(new URL(value).pathname).toLowerCase();
    const allowed =
      type === "video"
        ? [".mp4"]
        : type === "image"
          ? [".heic", ".heif", ".jpeg", ".jpg", ".png", ".webp"]
          : [".m4a", ".mp3"];
    return allowed.includes(extension) ? extension : undefined;
  } catch {
    return undefined;
  }
}

export async function writeMetadataFile(
  outputDir: string,
  metadata: TikwmMetadata,
): Promise<string> {
  return writeUniqueFile(
    outputDir,
    `tiktok-${sanitizeStem(metadata.postId, "metadata")}.json`,
    `${JSON.stringify(metadata, null, 2)}\n`,
  );
}

async function writeUniqueFile(
  outputDir: string,
  fileName: string,
  contents: string | Uint8Array,
): Promise<string> {
  const safeName = basename(fileName);
  const extension = extname(safeName);
  const stem = safeName.slice(0, safeName.length - extension.length);

  for (let index = 1; ; index += 1) {
    const candidate = index === 1 ? safeName : `${stem}-${index}${extension}`;
    const outputPath = join(outputDir, candidate);
    try {
      await writeOutputFile(outputPath, contents);
      return outputPath;
    } catch (error) {
      if (!isFileExistsError(error)) throw error;
    }
  }
}

export async function writeUniqueMediaFile(
  outputDir: string,
  fileName: string,
  response: Response,
  type: TikwmDownloadItem["type"],
  extension: string,
): Promise<string> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxMediaBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`TikWM ${type} download exceeds the 1 GiB limit`);
  }

  const body = response.body;
  if (!body) {
    throw new Error(`TikWM ${type} download returned an empty file`);
  }

  const safeName = basename(fileName);
  const fileExtension = extname(safeName);
  const stem = safeName.slice(0, safeName.length - fileExtension.length);
  await mkdir(outputDir, { recursive: true });

  for (let index = 1; ; index += 1) {
    const candidate =
      index === 1 ? safeName : `${stem}-${index}${fileExtension}`;
    const outputPath = join(outputDir, candidate);
    let handle: FileHandle;

    try {
      handle = await open(outputPath, "wx");
    } catch (error) {
      if (isFileExistsError(error)) continue;
      throw error;
    }

    try {
      const reader = body.getReader();
      const prefix: number[] = [];
      let total = 0;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxMediaBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`TikWM ${type} download exceeds the 1 GiB limit`);
        }
        for (const byte of value) {
          if (prefix.length === 16) break;
          prefix.push(byte);
        }
        await writeAll(handle, value);
      }

      if (total === 0) {
        throw new Error(`TikWM ${type} download returned an empty file`);
      }
      if (!hasExpectedSignature(type, extension, new Uint8Array(prefix))) {
        throw new Error(`TikWM ${type} download returned invalid media`);
      }

      await handle.sync();
      await handle.close();
      return outputPath;
    } catch (error) {
      await handle.close().catch(() => {});
      await rm(outputPath, { force: true });
      throw error;
    }
  }
}

async function writeAll(handle: FileHandle, value: Uint8Array): Promise<void> {
  let offset = 0;
  while (offset < value.byteLength) {
    const { bytesWritten } = await handle.write(
      value,
      offset,
      value.byteLength - offset,
    );
    if (bytesWritten === 0) {
      throw new Error("TikWM media download could not write output");
    }
    offset += bytesWritten;
  }
}

function hasExpectedSignature(
  type: TikwmDownloadItem["type"],
  extension: string,
  bytes: Uint8Array,
): boolean {
  if (type === "video" || extension === ".m4a") {
    return asciiAt(bytes, 4, "ftyp");
  }
  if (extension === ".mp3") {
    return (
      asciiAt(bytes, 0, "ID3") ||
      (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
    );
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (extension === ".png") {
    return (
      bytes[0] === 0x89 &&
      asciiAt(bytes, 1, "PNG") &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (extension === ".webp") {
    return asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
  }
  if (extension === ".heic" || extension === ".heif") {
    return asciiAt(bytes, 4, "ftyp");
  }
  return false;
}

function asciiAt(bytes: Uint8Array, offset: number, expected: string): boolean {
  return [...expected].every(
    (character, index) => bytes[offset + index] === character.charCodeAt(0),
  );
}

function sanitizeStem(value: string | undefined, fallback: string): string {
  const normalized = (value ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+|\.+$/g, "");
  return normalized || fallback;
}

export function resolveOutputDir(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new TypeError("TikWM output directory must not be empty");
  }
  return resolve(normalized);
}
