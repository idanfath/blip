import type { Stats } from "node:fs";
import { randomUUID } from "node:crypto";
import { link, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, extname, join, parse, resolve } from "node:path";

import { isFileExistsError } from "@src/shared/files/write-output-file.ts";

export type ValidatedPdfInput = {
  path: string;
  sizeBytes: number;
};

export type PreparedPdfOutput = {
  outputPath: string;
  temporaryPath: string;
  replaceSamePath: boolean;
};

export type PreparedPdfDirectory = {
  outputDir: string;
  temporaryDir: string;
};

export async function validatePdfInput(
  inputPath: string,
): Promise<ValidatedPdfInput> {
  const trimmed = inputPath.trim();

  if (!trimmed) {
    throw new TypeError("PDF input path must not be empty");
  }

  const path = resolve(trimmed);
  let metadata: Stats;

  try {
    metadata = await stat(path);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      throw new Error(`PDF input file not found: ${path}`);
    }
    throw error;
  }

  if (!metadata.isFile() || metadata.size === 0) {
    throw new TypeError(`PDF input must be a non-empty file: ${path}`);
  }

  await validatePdfSignature(path, "PDF input");
  return { path, sizeBytes: metadata.size };
}

export async function preparePdfOutput(
  inputPath: string,
  request: {
    outputPath?: string;
    overwrite?: boolean;
    replace?: boolean;
  },
  suffix: string,
): Promise<PreparedPdfOutput> {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("PDF output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("PDF overwrite requires an explicit output path");
  }

  const outputPath = request.outputPath
    ? resolvePdfOutputPath(request.outputPath)
    : request.replace === true
      ? inputPath
      : defaultSiblingPath(inputPath, suffix);
  const replaceSamePath = outputPath === inputPath;

  if (replaceSamePath && request.replace !== true) {
    throw new TypeError("use replace to replace the input PDF file");
  }

  if (!replaceSamePath && request.overwrite !== true) {
    await ensurePathAvailable(outputPath, "PDF output file");
  }

  await mkdir(dirname(outputPath), { recursive: true });
  const parts = parse(outputPath);
  const temporaryPath = join(
    parts.dir,
    `.${parts.name}.${randomUUID()}.blip-tmp.pdf`,
  );

  return { outputPath, temporaryPath, replaceSamePath };
}

export async function prepareExplicitPdfOutput(
  outputPath: string,
  overwrite = false,
): Promise<PreparedPdfOutput> {
  const resolved = resolvePdfOutputPath(outputPath);

  if (!overwrite) {
    await ensurePathAvailable(resolved, "PDF output file");
  }

  await mkdir(dirname(resolved), { recursive: true });
  const parts = parse(resolved);

  return {
    outputPath: resolved,
    temporaryPath: join(
      parts.dir,
      `.${parts.name}.${randomUUID()}.blip-tmp.pdf`,
    ),
    replaceSamePath: false,
  };
}

export async function validatePdfOutput(path: string): Promise<number> {
  let metadata: Stats;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error("PDF processor completed without producing an output file");
  }

  if (!metadata.isFile() || metadata.size === 0) {
    throw new Error("PDF processor produced an empty output file");
  }

  await validatePdfSignature(path, "PDF output");
  return metadata.size;
}

export async function commitPdfOutput(
  prepared: PreparedPdfOutput,
  overwrite = false,
): Promise<void> {
  try {
    if (prepared.replaceSamePath || overwrite) {
      await rename(prepared.temporaryPath, prepared.outputPath);
      return;
    }

    await link(prepared.temporaryPath, prepared.outputPath);
    await rm(prepared.temporaryPath);
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(`PDF output file already exists: ${prepared.outputPath}`);
    }
    throw error;
  }
}

export async function preparePdfOutputDirectory(
  inputPath: string,
  outputDir?: string,
  suffix = "split",
): Promise<PreparedPdfDirectory> {
  const resolved = outputDir
    ? resolveNonEmptyPath(outputDir, "PDF output directory")
    : defaultSiblingDirectory(inputPath, suffix);

  await ensurePathAvailable(resolved, "PDF output directory");
  await mkdir(dirname(resolved), { recursive: true });
  const temporaryDir = join(
    dirname(resolved),
    `.${basename(resolved)}.${randomUUID()}.blip-tmp`,
  );
  await mkdir(temporaryDir);

  return { outputDir: resolved, temporaryDir };
}

export async function validateSplitOutputs(
  directory: string,
): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = entries
    .filter(
      (entry) => entry.isFile() && extname(entry.name).toLowerCase() === ".pdf",
    )
    .map((entry) => join(directory, entry.name))
    .sort();

  if (paths.length === 0) {
    throw new Error("pdfcpu split produced no PDF files");
  }

  for (const path of paths) {
    await validatePdfOutput(path);
  }

  return paths;
}

export async function commitPdfOutputDirectory(
  prepared: PreparedPdfDirectory,
): Promise<void> {
  try {
    await rename(prepared.temporaryDir, prepared.outputDir);
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(
        `PDF output directory already exists: ${prepared.outputDir}`,
      );
    }
    throw error;
  }
}

export function finalOutputPaths(
  temporaryPaths: readonly string[],
  outputDir: string,
): string[] {
  return temporaryPaths.map((path) => join(outputDir, basename(path)));
}

function resolvePdfOutputPath(path: string): string {
  const resolved = resolveNonEmptyPath(path, "PDF output path");

  if (extname(resolved).toLowerCase() !== ".pdf") {
    throw new TypeError("PDF output path must use a .pdf extension");
  }

  return resolved;
}

function resolveNonEmptyPath(path: string, label: string): string {
  const trimmed = path.trim();

  if (!trimmed) {
    throw new TypeError(`${label} must not be empty`);
  }

  return resolve(trimmed);
}

function defaultSiblingPath(inputPath: string, suffix: string): string {
  const parts = parse(inputPath);
  return join(parts.dir, `${parts.name}-${suffix}.pdf`);
}

function defaultSiblingDirectory(inputPath: string, suffix: string): string {
  const parts = parse(inputPath);
  return join(parts.dir, `${parts.name}-${suffix}`);
}

async function ensurePathAvailable(path: string, label: string): Promise<void> {
  try {
    await stat(path);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return;
    }
    throw error;
  }

  throw new Error(`${label} already exists: ${path}`);
}

async function validatePdfSignature(
  path: string,
  label: string,
): Promise<void> {
  const handle = await open(path, "r");

  try {
    const bytes = Buffer.alloc(5);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);

    if (bytesRead !== bytes.length || bytes.toString("ascii") !== "%PDF-") {
      throw new TypeError(`${label} is not a PDF file`);
    }
  } finally {
    await handle.close();
  }
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
