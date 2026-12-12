import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { link, mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, extname, join, parse, resolve } from "node:path";

import { readPathMetadata } from "@src/shared/files/commit-staged-files.ts";
import { isFileExistsError } from "@src/shared/files/write-output-file.ts";

import type { MediaTransformResult, TransformDestination } from "../types.ts";

export type ValidatedInput = {
  path: string;
  sizeBytes: number;
};

type PreparedOutput = {
  outputPath: string;
  temporaryPath: string;
  replaceSamePath: boolean;
  removeSourceAfterWrite: boolean;
};

type OutputRequest = TransformDestination &
  Pick<MediaTransformResult, "operation" | "format">;

export function resolveSplitOutputDir(
  inputPath: string,
  requestedOutputDir: string | undefined,
): string {
  if (requestedOutputDir !== undefined) {
    const trimmed = requestedOutputDir.trim();

    if (!trimmed) {
      throw new TypeError("audio split output directory must not be empty");
    }

    return resolve(trimmed);
  }

  const input = parse(inputPath);
  return join(input.dir, `${input.name}-parts`);
}

export async function ensureOutputDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { recursive: true });
  } catch {
    throw new Error(
      `audio split output directory could not be created: ${path}`,
    );
  }

  const metadata = await stat(path);
  if (!metadata.isDirectory()) {
    throw new Error(`audio split output must be a directory: ${path}`);
  }
}

export async function validateSplitTargets(
  paths: readonly string[],
  overwrite: boolean,
): Promise<void> {
  for (const path of paths) {
    const metadata = await readPathMetadata(path);

    if (!metadata) {
      continue;
    }

    if (metadata.isDirectory()) {
      throw new Error(`audio split output target is a directory: ${path}`);
    }

    if (!overwrite) {
      throw new Error(`audio split output already exists: ${path}`);
    }
  }
}

export async function validateInput(value: string): Promise<ValidatedInput> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("media input path must not be empty");
  }

  const path = resolve(trimmed);
  let metadata: Stats;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error(`media input file was not found: ${path}`);
  }

  if (!metadata.isFile()) {
    throw new Error(`media input must be a regular file: ${path}`);
  }

  if (metadata.size === 0) {
    throw new Error("media input file is empty");
  }

  return { path, sizeBytes: metadata.size };
}

export async function validateOutputFile(
  path: string,
): Promise<{ sizeBytes: number }> {
  let metadata: Stats;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error("FFmpeg completed without producing an output file");
  }

  if (!metadata.isFile() || metadata.size === 0) {
    throw new Error("FFmpeg produced an empty output file");
  }

  return { sizeBytes: metadata.size };
}

export async function prepareOutput(
  inputPath: string,
  request: OutputRequest,
): Promise<PreparedOutput> {
  validateDestination(request);
  const outputPath = resolveOutputPath(inputPath, request);
  validateOutputExtension(outputPath, request.format);

  if (outputPath === inputPath && request.replace !== true) {
    throw new TypeError("use replace to replace the input media file");
  }

  const replaceSamePath = outputPath === inputPath;
  const removeSourceAfterWrite = request.replace === true && !replaceSamePath;

  if (!replaceSamePath && request.overwrite !== true) {
    await ensureDestinationAvailable(outputPath);
  }

  await mkdir(dirname(outputPath), { recursive: true });
  const parts = parse(outputPath);
  const temporaryPath = join(
    parts.dir,
    `.${parts.name}.${randomUUID()}.blip-tmp${parts.ext}`,
  );

  return {
    outputPath,
    temporaryPath,
    replaceSamePath,
    removeSourceAfterWrite,
  };
}

function validateDestination(request: TransformDestination): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("media output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("media overwrite requires an explicit output path");
  }
}

function resolveOutputPath(inputPath: string, request: OutputRequest): string {
  if (request.outputPath !== undefined) {
    const trimmed = request.outputPath.trim();

    if (!trimmed) {
      throw new TypeError("media output path must not be empty");
    }

    return resolve(trimmed);
  }

  const parts = parse(inputPath);
  const extension = extensionForFormat(request.format);

  if (request.replace === true) {
    return extname(inputPath).toLowerCase() === extension
      ? inputPath
      : join(parts.dir, `${parts.name}${extension}`);
  }

  if (request.operation === "compress") {
    return join(parts.dir, `${parts.name}-compressed.mp4`);
  }

  if (request.operation === "trim") {
    return join(parts.dir, `${parts.name}-trimmed${extension}`);
  }

  if (request.operation === "thumbnail") {
    return join(parts.dir, `${parts.name}-thumbnail${extension}`);
  }

  if (request.operation === "resize") {
    return join(parts.dir, `${parts.name}-resized${extension}`);
  }

  if (request.operation === "crop") {
    return join(parts.dir, `${parts.name}-cropped${extension}`);
  }

  if (request.operation === "rotate") {
    return join(parts.dir, `${parts.name}-rotated${extension}`);
  }

  return extname(inputPath).toLowerCase() === extension
    ? join(
        parts.dir,
        `${parts.name}-${request.operation === "remux" ? "remuxed" : "converted"}${extension}`,
      )
    : join(parts.dir, `${parts.name}${extension}`);
}

function validateOutputExtension(
  outputPath: string,
  format: MediaTransformResult["format"],
): void {
  const extension = extname(outputPath).toLowerCase();
  const expected = format === "jpeg" ? [".jpg", ".jpeg"] : [`.${format}`];

  if (!expected.includes(extension)) {
    throw new TypeError(
      `media output extension must match ${format}: ${expected.join(" or ")}`,
    );
  }
}

function extensionForFormat(format: MediaTransformResult["format"]): string {
  return format === "jpeg" ? ".jpg" : `.${format}`;
}

async function ensureDestinationAvailable(outputPath: string): Promise<void> {
  try {
    await stat(outputPath);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return;
    }
    throw error;
  }

  throw new Error(`media output file already exists: ${outputPath}`);
}

export async function commitOutput(
  prepared: PreparedOutput,
  inputPath: string,
  overwrite: boolean,
): Promise<void> {
  try {
    if (prepared.replaceSamePath || overwrite) {
      await rename(prepared.temporaryPath, prepared.outputPath);
    } else {
      await link(prepared.temporaryPath, prepared.outputPath);
      await rm(prepared.temporaryPath);
    }

    if (prepared.removeSourceAfterWrite) {
      await rm(inputPath);
    }
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(
        `media output file already exists: ${prepared.outputPath}`,
      );
    }
    throw error;
  }
}

function isFileNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}
