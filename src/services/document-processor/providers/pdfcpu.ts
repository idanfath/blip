import type { Stats } from "node:fs";
import { copyFile, readdir, rm, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import { defaultPdfcpuConfig, type PdfcpuConfig } from "../config.ts";
import { pdfValidationModes } from "../types.ts";
import type {
  CreatePdfRequest,
  CreatePdfResult,
  DocumentToolDiagnostic,
  ExtractPdfRequest,
  InspectPdfRequest,
  InspectPdfResult,
  MergePdfRequest,
  MergePdfResult,
  PdfMetadataTransformResult,
  PdfPageTransformResult,
  PdfValidationMode,
  RemovePdfMetadataRequest,
  RemovePdfPagesRequest,
  ReorderPdfPagesRequest,
  RotatePdfRequest,
  RotatePdfResult,
  SetPdfMetadataRequest,
  SplitPdfRequest,
  SplitPdfResult,
  ValidatePdfRequest,
  ValidatePdfResult,
} from "../types.ts";
import {
  commitPdfOutput,
  commitPdfOutputDirectory,
  finalOutputPaths,
  prepareExplicitPdfOutput,
  preparePdfOutput,
  preparePdfOutputDirectory,
  validatePdfInput,
  validatePdfOutput,
  validateSplitOutputs,
} from "./pdf-files.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type PdfcpuDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;
const readGlobalArgs = ["--conf", "disable", "--offline"] as const;
const globalArgs = [...readGlobalArgs, "--quiet"] as const;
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

export class PdfcpuProvider {
  readonly config: PdfcpuConfig;
  private readonly dependencies: PdfcpuDependencies;

  constructor(
    config: Partial<PdfcpuConfig> = {},
    dependencies: Partial<PdfcpuDependencies> = {},
  ) {
    this.config = {
      binary: config.binary?.trim() || defaultPdfcpuConfig.binary,
      timeoutMs: config.timeoutMs ?? defaultPdfcpuConfig.timeoutMs,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async inspect(request: InspectPdfRequest): Promise<InspectPdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const result = await this.executeResult(
      [...readGlobalArgs, "info", "--json", input.path],
      "pdfcpu info",
    );

    return parsePdfInfo(
      result.stdout,
      input.path,
      input.sizeBytes,
      Math.round(performance.now() - startedAt),
    );
  }

  async validate(request: ValidatePdfRequest): Promise<ValidatePdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const mode = validateValidationMode(request.mode ?? "relaxed");

    await this.execute(
      [...globalArgs, "validate", "--mode", mode, input.path],
      "pdfcpu validation",
    );

    return {
      provider: "pdfcpu",
      operation: "validate",
      inputPath: input.path,
      mode,
      valid: true,
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  async setMetadata(
    request: SetPdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const update = validateMetadataUpdate(request);
    const prepared = await preparePdfOutput(input.path, request, "metadata");

    try {
      await copyFile(input.path, prepared.temporaryPath);

      if (update.properties.length > 0) {
        await this.execute(
          [
            ...globalArgs,
            "properties",
            "add",
            prepared.temporaryPath,
            ...update.properties,
          ],
          "pdfcpu metadata properties",
        );
      }

      if (update.keywords !== undefined) {
        // pdfcpu exits 1 when removing keywords from a PDF that has none
        const current = await this.inspect({ inputPath: input.path });
        if (current.keywords.length > 0) {
          await this.execute(
            [...globalArgs, "keywords", "remove", prepared.temporaryPath],
            "pdfcpu metadata keywords",
          );
        }

        if (update.keywords.length > 0) {
          await this.execute(
            [
              ...globalArgs,
              "keywords",
              "add",
              prepared.temporaryPath,
              ...update.keywords,
            ],
            "pdfcpu metadata keywords",
          );
        }
      }

      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "metadata-set",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async removeMetadata(
    request: RemovePdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const removal = validateMetadataRemoval(request);
    const currentMetadata = removal.allProperties
      ? await this.inspect({ inputPath: input.path })
      : undefined;
    const prepared = await preparePdfOutput(
      input.path,
      request,
      "metadata-removed",
    );

    try {
      await copyFile(input.path, prepared.temporaryPath);

      const standardProperties = removal.allProperties
        ? [
            ...(currentMetadata?.title ? ["Title"] : []),
            ...(currentMetadata?.author ? ["Author"] : []),
            ...(currentMetadata?.subject ? ["Subject"] : []),
          ]
        : removal.properties.filter(isStandardMetadataProperty);

      for (const property of standardProperties) {
        await this.execute(
          [
            ...globalArgs,
            "properties",
            "remove",
            prepared.temporaryPath,
            property,
          ],
          "pdfcpu metadata properties",
        );
      }

      if (
        removal.allProperties &&
        Object.keys(currentMetadata?.properties ?? {}).length > 0
      ) {
        await this.execute(
          [...globalArgs, "properties", "remove", prepared.temporaryPath],
          "pdfcpu metadata properties",
        );
      } else {
        const customProperties = removal.properties.filter(
          (property) => !isStandardMetadataProperty(property),
        );

        if (customProperties.length > 0) {
          await this.execute(
            [
              ...globalArgs,
              "properties",
              "remove",
              prepared.temporaryPath,
              ...customProperties,
            ],
            "pdfcpu metadata properties",
          );
        }
      }

      if (
        removal.keywords &&
        (!currentMetadata || currentMetadata.keywords.length > 0)
      ) {
        await this.execute(
          [...globalArgs, "keywords", "remove", prepared.temporaryPath],
          "pdfcpu metadata keywords",
        );
      }

      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "metadata-remove",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async extract(request: ExtractPdfRequest): Promise<PdfPageTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const pages = validateRequiredPages(request.pages);
    const prepared = await preparePdfOutput(input.path, request, "extracted");

    try {
      await this.execute(
        [
          ...globalArgs,
          "trim",
          "--pages",
          pages,
          input.path,
          prepared.temporaryPath,
        ],
        "pdfcpu extract pages",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "extract",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        pages,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async remove(
    request: RemovePdfPagesRequest,
  ): Promise<PdfPageTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const pages = validateRequiredPages(request.pages);
    const prepared = await preparePdfOutput(input.path, request, "removed");

    try {
      await this.execute(
        [
          ...globalArgs,
          "pages",
          "remove",
          "--pages",
          pages,
          input.path,
          prepared.temporaryPath,
        ],
        "pdfcpu remove pages",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "remove",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        pages,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async reorder(
    request: ReorderPdfPagesRequest,
  ): Promise<PdfPageTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const pages = validateRequiredPages(request.pages);
    const prepared = await preparePdfOutput(input.path, request, "reordered");

    try {
      await this.execute(
        [
          ...globalArgs,
          "collect",
          "--pages",
          pages,
          input.path,
          prepared.temporaryPath,
        ],
        "pdfcpu reorder pages",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "reorder",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        pages,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async create(request: CreatePdfRequest): Promise<CreatePdfResult> {
    const startedAt = performance.now();
    const inputPaths = await resolveImageInputs(request.inputPaths);
    const prepared = await prepareExplicitPdfOutput(
      request.outputPath,
      request.overwrite === true,
    );

    try {
      await this.execute(
        [...globalArgs, "import", prepared.temporaryPath, ...inputPaths],
        "pdfcpu image import",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "create",
        inputPaths,
        outputPath: prepared.outputPath,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async merge(request: MergePdfRequest): Promise<MergePdfResult> {
    const startedAt = performance.now();

    if (request.inputPaths.length < 2) {
      throw new TypeError("PDF merge requires at least two input files");
    }

    const inputs = await Promise.all(request.inputPaths.map(validatePdfInput));
    const prepared = await prepareExplicitPdfOutput(
      request.outputPath,
      request.overwrite === true,
    );

    if (inputs.some((input) => input.path === prepared.outputPath)) {
      throw new TypeError("PDF merge output must differ from every input file");
    }

    try {
      await this.execute(
        [
          ...globalArgs,
          "merge",
          prepared.temporaryPath,
          ...inputs.map((input) => input.path),
        ],
        "pdfcpu merge",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "merge",
        inputPaths: inputs.map((input) => input.path),
        outputPath: prepared.outputPath,
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async split(request: SplitPdfRequest): Promise<SplitPdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const span = validateSpan(request.span ?? 1);
    const prepared = await preparePdfOutputDirectory(
      input.path,
      request.outputDir,
    );

    try {
      await this.execute(
        [
          ...globalArgs,
          "split",
          input.path,
          prepared.temporaryDir,
          String(span),
        ],
        "pdfcpu split",
      );
      const temporaryPaths = await validateSplitOutputs(prepared.temporaryDir);
      await commitPdfOutputDirectory(prepared);

      return {
        provider: "pdfcpu",
        operation: "split",
        inputPath: input.path,
        outputDir: prepared.outputDir,
        outputPaths: finalOutputPaths(temporaryPaths, prepared.outputDir),
        span,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryDir, { recursive: true, force: true });
    }
  }

  async rotate(request: RotatePdfRequest): Promise<RotatePdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const degrees = validateRotation(request.degrees);
    const pages = validatePages(request.pages);
    const prepared = await preparePdfOutput(input.path, request, "rotated");

    try {
      await this.execute(
        [
          ...globalArgs,
          "rotate",
          ...(pages ? ["--pages", pages] : []),
          input.path,
          String(degrees),
          prepared.temporaryPath,
        ],
        "pdfcpu rotate",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "pdfcpu",
        operation: "rotate",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        degrees,
        ...(pages ? { pages } : {}),
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async diagnose(): Promise<DocumentToolDiagnostic> {
    const configuredBinary = this.config.binary;
    const resolvedPath = this.dependencies.which(configuredBinary);

    if (!resolvedPath) {
      return {
        name: "pdfcpu",
        ok: false,
        configuredBinary,
        error: `executable not found: ${configuredBinary}`,
      };
    }

    try {
      const result = await this.dependencies.runProcess(
        resolvedPath,
        ["--conf", "disable", "version"],
        {
          maxOutputBytes: maxProcessOutputBytes,
          timeoutMs: doctorTimeoutMs,
        },
      );
      const version = extractVersion(result.stdout || result.stderr);

      if (result.timedOut) {
        return diagnosticFailure(
          configuredBinary,
          resolvedPath,
          `version check timed out after ${doctorTimeoutMs}ms`,
          version,
        );
      }

      if (result.exitCode !== 0) {
        return diagnosticFailure(
          configuredBinary,
          resolvedPath,
          `version check exited with code ${result.exitCode}`,
          version,
        );
      }

      return {
        name: "pdfcpu",
        ok: true,
        configuredBinary,
        resolvedPath,
        ...(version ? { version } : {}),
      };
    } catch (error) {
      return diagnosticFailure(
        configuredBinary,
        resolvedPath,
        error instanceof Error ? error.message : "version check failed",
      );
    }
  }

  private async execute(args: readonly string[], label: string): Promise<void> {
    await this.executeResult(args, label);
  }

  private async executeResult(
    args: readonly string[],
    label: string,
  ): Promise<ProcessResult> {
    const binary = this.dependencies.which(this.config.binary);

    if (!binary) {
      throw new Error(`pdfcpu executable not found: ${this.config.binary}`);
    }

    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Error(`failed to start pdfcpu${reason}`);
    }

    if (result.timedOut) {
      throw new Error(`${label} timed out`);
    }

    if (result.exitCode !== 0) {
      throw new Error(`${label} failed with exit code ${result.exitCode}`);
    }

    return result;
  }
}

function validateValidationMode(value: PdfValidationMode): PdfValidationMode {
  if (!pdfValidationModes.includes(value)) {
    throw new TypeError(
      `PDF validation mode must be one of: ${pdfValidationModes.join(", ")}`,
    );
  }

  return value;
}

function validateMetadataUpdate(request: SetPdfMetadataRequest): {
  properties: string[];
  keywords?: string[];
} {
  const properties: string[] = [];

  for (const [name, value] of [
    ["Title", request.title],
    ["Author", request.author],
    ["Subject", request.subject],
  ] as const) {
    if (value !== undefined) {
      properties.push(`${name} = ${validateMetadataValue(value, name)}`);
    }
  }

  for (const [name, value] of Object.entries(request.properties ?? {})) {
    const normalizedName = validateMetadataPropertyName(name);

    if (["title", "author", "subject"].includes(normalizedName.toLowerCase())) {
      throw new TypeError(
        `PDF metadata property ${normalizedName} must use its dedicated field`,
      );
    }

    properties.push(
      `${normalizedName} = ${validateMetadataValue(value, normalizedName)}`,
    );
  }

  const keywords =
    request.keywords === undefined
      ? undefined
      : deduplicateMetadataValues(request.keywords, "keyword");

  if (properties.length === 0 && keywords === undefined) {
    throw new TypeError(
      "PDF metadata set requires at least one metadata value",
    );
  }

  return { properties, ...(keywords !== undefined ? { keywords } : {}) };
}

function validateMetadataRemoval(request: RemovePdfMetadataRequest): {
  allProperties: boolean;
  keywords: boolean;
  properties: string[];
} {
  const hasSpecificRemoval =
    request.title === true ||
    request.author === true ||
    request.subject === true ||
    request.keywords === true ||
    (request.properties?.length ?? 0) > 0;

  if (request.all === true && hasSpecificRemoval) {
    throw new TypeError(
      "PDF metadata all removal cannot be combined with specific metadata fields",
    );
  }

  if (request.all === true) {
    return { allProperties: true, keywords: true, properties: [] };
  }

  const properties = [
    ...(request.title === true ? ["Title"] : []),
    ...(request.author === true ? ["Author"] : []),
    ...(request.subject === true ? ["Subject"] : []),
    ...(request.properties ?? []).map(validateMetadataPropertyName),
  ];
  const uniqueProperties = [
    ...new Map(
      properties.map((name) => [name.toLowerCase(), name] as const),
    ).values(),
  ];

  if (uniqueProperties.length === 0 && request.keywords !== true) {
    throw new TypeError(
      "PDF metadata remove requires at least one metadata field",
    );
  }

  return {
    allProperties: false,
    keywords: request.keywords === true,
    properties: uniqueProperties,
  };
}

function isStandardMetadataProperty(value: string): boolean {
  return ["title", "author", "subject"].includes(value.toLowerCase());
}

function validateMetadataPropertyName(value: string): string {
  const name = value.trim();

  if (!name || name.includes("=") || name.includes("\0")) {
    throw new TypeError(
      "PDF metadata property name must be non-empty and exclude =",
    );
  }

  return name;
}

function validateMetadataValue(value: string, label: string): string {
  const normalized = value.trim();

  if (!normalized || normalized.includes("\0")) {
    throw new TypeError(`PDF metadata ${label} must not be empty`);
  }

  return normalized;
}

function deduplicateMetadataValues(
  values: readonly string[],
  label: string,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const normalized = validateMetadataValue(value, label);
    const key = normalized.toLocaleLowerCase("en");

    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }

  return result;
}

function validateSpan(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError("PDF split span must be a positive integer");
  }

  return value;
}

function validateRotation(value: number): number {
  if (!Number.isSafeInteger(value) || value === 0 || value % 90 !== 0) {
    throw new TypeError(
      "PDF rotation must be a non-zero multiple of 90 degrees",
    );
  }

  return value;
}

function validatePages(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  return validateRequiredPages(value);
}

function validateRequiredPages(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("PDF page selection must not be empty");
  }

  return trimmed;
}

async function resolveImageInputs(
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

function parsePdfInfo(
  value: string,
  inputPath: string,
  sizeBytes: number,
  durationMs: number,
): InspectPdfResult {
  let payload: unknown;

  try {
    payload = JSON.parse(value);
  } catch {
    throw new Error("pdfcpu info returned invalid JSON");
  }

  if (
    !isRecord(payload) ||
    !Array.isArray(payload.infos) ||
    payload.infos.length !== 1
  ) {
    throw new Error("pdfcpu info returned an invalid response");
  }

  const info = payload.infos[0];

  if (!isRecord(info)) {
    throw new Error("pdfcpu info returned an invalid response");
  }

  const version = readRequiredString(info.version, "version");
  const pageCount = readPositiveInteger(info.pageCount, "page count");
  const pageSizes = readPageSizes(info.pageSizes);

  return {
    provider: "pdfcpu",
    inputPath,
    version,
    pageCount,
    pageSizes,
    ...optionalStringField("title", info.title),
    ...optionalStringField("author", info.author),
    ...optionalStringField("subject", info.subject),
    ...optionalStringField("producer", info.producer),
    ...optionalStringField("creator", info.creator),
    ...optionalStringField("creationDate", info.creationDate),
    ...optionalStringField("modificationDate", info.modificationDate),
    encrypted: info.encrypted === true,
    linearized: info.linearized === true,
    bookmarks: info.bookmarks === true,
    form: info.form === true,
    signatures: info.signatures === true,
    keywords: readStringArray(info.keywords, "keywords"),
    properties: readStringRecord(info.properties, "properties"),
    sizeBytes,
    durationMs,
  };
}

function readStringArray(value: unknown, label: string): string[] {
  if (value === null || value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value.map((entry) => {
    if (typeof entry !== "string" || !entry.trim()) {
      throw new Error(`pdfcpu info returned invalid ${label}`);
    }
    return entry.trim();
  });
}

function readStringRecord(
  value: unknown,
  label: string,
): Record<string, string> {
  if (value === null || value === undefined) {
    return {};
  }

  if (!isRecord(value)) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  const result: Record<string, string> = {};

  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      throw new Error(`pdfcpu info returned invalid ${label}`);
    }
    result[key] = entry;
  }

  return result;
}

function readPageSizes(value: unknown): { width: number; height: number }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("pdfcpu info returned no page sizes");
  }

  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error("pdfcpu info returned invalid page sizes");
    }

    const width = readPositiveNumber(entry.width, "page width");
    const height = readPositiveNumber(entry.height, "page height");
    return { width, height };
  });
}

function readRequiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value.trim();
}

function readPositiveInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value as number;
}

function readPositiveNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value;
}

function optionalStringField<K extends string>(
  key: K,
  value: unknown,
): Partial<Record<K, string>> {
  if (typeof value !== "string" || !value.trim()) {
    return {};
  }

  return { [key]: value.trim() } as Record<K, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function diagnosticFailure(
  configuredBinary: string,
  resolvedPath: string,
  error: string,
  version?: string,
): DocumentToolDiagnostic {
  return {
    name: "pdfcpu",
    ok: false,
    configuredBinary,
    resolvedPath,
    ...(version ? { version } : {}),
    error,
  };
}

function extractVersion(value: string): string | undefined {
  const match = value.match(/^version:\s*(.+)$/m);
  return match?.[1]?.trim() || value.trim().split(/\r?\n/, 1)[0] || undefined;
}
