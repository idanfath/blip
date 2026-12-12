import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";

export async function validateParseInputFile(
  value: string,
  maxBytes?: number,
): Promise<{ path: string; sizeBytes: number }> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("parse input path must not be empty");
  }

  const path = resolve(trimmed);
  let metadata: Stats;

  try {
    metadata = await stat(path);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      throw new Error(`parse input file not found: ${path}`);
    }
    throw error;
  }

  if (!metadata.isFile() || metadata.size <= 0) {
    throw new TypeError(`parse input must be a non-empty file: ${path}`);
  }

  if (maxBytes !== undefined && metadata.size > maxBytes) {
    throw new TypeError(`parse input exceeds the ${maxBytes} byte size limit`);
  }

  return { path, sizeBytes: metadata.size };
}

export function validateParsePageSelection(
  value: string | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("parse page selection must not be empty");
  }

  for (const part of normalized.split(",")) {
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

export type SupportedImageContentType =
  | "image/gif"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export async function readBoundedBytes(
  response: Response,
  limit: number,
  label: string,
): Promise<Uint8Array> {
  const rawLength = response.headers.get("content-length")?.trim();
  const declaredLength = rawLength ? Number(rawLength) : undefined;

  if (
    declaredLength !== undefined &&
    Number.isFinite(declaredLength) &&
    declaredLength > limit
  ) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`${label} exceeds the size limit`);
  }

  if (!response.body) {
    return new Uint8Array(0);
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
      await reader.cancel().catch(() => {});
      throw new Error(`${label} exceeds the size limit`);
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

export function normalizeContentType(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.split(";", 1)[0]?.trim().toLowerCase();
  return normalized || undefined;
}

export function detectImageContentType(
  bytes: Uint8Array,
): SupportedImageContentType | undefined {
  if (startsWithBytes(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) {
    return "image/png";
  }

  if (startsWithBytes(bytes, [255, 216, 255])) {
    return "image/jpeg";
  }

  if (
    startsWithBytes(bytes, [71, 73, 70, 56, 55, 97]) ||
    startsWithBytes(bytes, [71, 73, 70, 56, 57, 97])
  ) {
    return "image/gif";
  }

  if (
    startsWithBytes(bytes, [82, 73, 70, 70]) &&
    bytes[8] === 87 &&
    bytes[9] === 69 &&
    bytes[10] === 66 &&
    bytes[11] === 80
  ) {
    return "image/webp";
  }

  return undefined;
}

export function hasImageSignature(
  bytes: Uint8Array,
  contentType: string,
): boolean {
  return detectImageContentType(bytes) === contentType;
}

function startsWithBytes(bytes: Uint8Array, signature: number[]): boolean {
  return (
    bytes.byteLength >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte)
  );
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export type ImageReferenceTarget = {
  destination: string;
  angleBracket?: boolean;
};

export function rewriteMarkdownImageReferences(
  markdown: string,
  resolveTarget: (destination: string) => ImageReferenceTarget | undefined,
): string {
  const withMarkdownImages = markdown.replace(
    /(!\[[^\]\n]*\]\()(<[^>\n]+>|[^\s)]+)([^)\n]*\))/g,
    (match, prefix: string, destination: string, suffix: string) => {
      const hasAngleBrackets =
        destination.startsWith("<") && destination.endsWith(">");
      const unwrapped = hasAngleBrackets
        ? destination.slice(1, -1)
        : destination;
      const target = resolveTarget(unwrapped);
      if (!target) {
        return match;
      }

      const formatted =
        target.angleBracket || hasAngleBrackets || /\s/.test(target.destination)
          ? `<${target.destination}>`
          : target.destination;
      return `${prefix}${formatted}${suffix}`;
    },
  );

  return withMarkdownImages.replace(
    /(<img\b)((?:[^>"'/]|\/(?!\s*>)|"[^"]*"|'[^']*')*)(\s*\/?)>/gi,
    (fullTag, tagPrefix: string, attributes: string, closingSuffix: string) => {
      let replaced = false;
      const updatedAttributes = attributes.replace(
        /(\s*)([A-Za-z_:][-A-Za-z0-9_:.]*)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
        (
          attrMatch: string,
          leadingSpace: string,
          attrName: string,
          equals: string | undefined,
          doubleQuoted: string | undefined,
          singleQuoted: string | undefined,
          unquoted: string | undefined,
        ) => {
          if (attrName.toLowerCase() !== "src" || equals === undefined) {
            return attrMatch;
          }

          const rawValue = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
          const target = resolveTarget(rawValue);
          if (!target) {
            return attrMatch;
          }

          replaced = true;
          const quote =
            doubleQuoted !== undefined
              ? '"'
              : singleQuoted !== undefined
                ? "'"
                : /\s/.test(target.destination)
                  ? '"'
                  : "";
          return `${leadingSpace}${attrName}${equals}${quote}${target.destination}${quote}`;
        },
      );

      return replaced
        ? `${tagPrefix}${updatedAttributes}${closingSuffix}>`
        : fullTag;
    },
  );
}
