import { rm } from "node:fs/promises";

import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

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
import { resolveImageInputs } from "./pdfcpu-images.ts";
import { parsePdfInfo } from "./pdfcpu-info.ts";
import { removePdfMetadata, setPdfMetadata } from "./pdfcpu-metadata.ts";

type PdfcpuDependencies = {
  which: (binary: string) => string | null;
  runProcess: typeof runProcess;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;
const readGlobalArgs = ["--conf", "disable", "--offline"] as const;
const globalArgs = [...readGlobalArgs, "--quiet"] as const;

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
      ["validate", "--mode", mode, input.path],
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
    return setPdfMetadata(
      request,
      this.inspect.bind(this),
      this.execute.bind(this),
    );
  }

  async removeMetadata(
    request: RemovePdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult> {
    return removePdfMetadata(
      request,
      this.inspect.bind(this),
      this.execute.bind(this),
    );
  }

  async extract(request: ExtractPdfRequest): Promise<PdfPageTransformResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const pages = validateRequiredPages(request.pages);
    const prepared = await preparePdfOutput(input.path, request, "extracted");

    try {
      await this.execute(
        ["trim", "--pages", pages, input.path, prepared.temporaryPath],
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
        ["collect", "--pages", pages, input.path, prepared.temporaryPath],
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
        ["import", prepared.temporaryPath, ...inputPaths],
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
        ["merge", prepared.temporaryPath, ...inputs.map((input) => input.path)],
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
        ["split", input.path, prepared.temporaryDir, String(span)],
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
    await this.executeResult([...globalArgs, ...args], label);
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
