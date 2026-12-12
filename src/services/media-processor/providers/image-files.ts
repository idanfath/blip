import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { TransformDestination } from "../types.ts";

export async function validateInputPath(value: string): Promise<string> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("image input path must not be empty");
  }

  const inputPath = resolve(trimmed);
  let metadata: Stats;

  try {
    metadata = await stat(inputPath);
  } catch {
    throw new Error(`image input file was not found: ${inputPath}`);
  }

  if (!metadata.isFile()) {
    throw new Error(`image input must be a regular file: ${inputPath}`);
  }

  return inputPath;
}

export function validateDestination(request: TransformDestination): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("image output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("image overwrite requires an explicit output path");
  }
}
