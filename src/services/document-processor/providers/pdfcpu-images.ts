import type { Stats } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

const supportedImageExtensions = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".tif",
  ".tiff",
  ".webp",
]);
const naturalNameCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export async function resolveImageInputs(
  inputPaths: readonly string[],
): Promise<string[]> {
  if (inputPaths.length === 0) {
    throw new TypeError("PDF create requires at least one image or directory");
  }

  const resolvedInputs: string[] = [];

  for (const rawPath of inputPaths) {
    const trimmed = rawPath.trim();

    if (!trimmed) {
      throw new TypeError("PDF create input path must not be empty");
    }

    const inputPath = resolve(trimmed);
    let metadata: Stats;

    try {
      metadata = await stat(inputPath);
    } catch (error) {
      if (isFileNotFoundError(error)) {
        throw new Error(`PDF create input path not found: ${inputPath}`);
      }
      throw error;
    }

    if (metadata.isFile()) {
      await validateImageFile(inputPath, metadata.size);
      resolvedInputs.push(inputPath);
      continue;
    }

    if (!metadata.isDirectory()) {
      throw new TypeError(
        `PDF create input must be an image or directory: ${inputPath}`,
      );
    }

    const entries = (await readdir(inputPath, { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isFile() &&
          supportedImageExtensions.has(extname(entry.name).toLowerCase()),
      )
      .sort((left, right) =>
        naturalNameCollator.compare(left.name, right.name),
      );

    if (entries.length === 0) {
      throw new TypeError(
        `PDF create directory contains no supported images: ${inputPath}`,
      );
    }

    for (const entry of entries) {
      const path = join(inputPath, entry.name);
      const imageMetadata = await stat(path);
      await validateImageFile(path, imageMetadata.size);
      resolvedInputs.push(path);
    }
  }

  return resolvedInputs;
}

async function validateImageFile(
  path: string,
  sizeBytes: number,
): Promise<void> {
  if (!supportedImageExtensions.has(extname(path).toLowerCase())) {
    throw new TypeError(
      `PDF create supports JPG, JPEG, PNG, TIFF, and WebP images: ${path}`,
    );
  }

  if (sizeBytes <= 0) {
    throw new TypeError(`PDF create image must not be empty: ${path}`);
  }
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
