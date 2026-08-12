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
  let metadata;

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

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
