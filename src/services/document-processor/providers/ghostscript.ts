import { rm } from "node:fs/promises";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import { defaultGhostscriptConfig, type GhostscriptConfig } from "../config.ts";
import {
  documentCompressionLevels,
  type CompressPdfRequest,
  type CompressPdfResult,
  type DocumentCompressionLevel,
  type DocumentToolDiagnostic,
} from "../types.ts";
import {
  commitPdfOutput,
  preparePdfOutput,
  validatePdfInput,
  validatePdfOutput,
} from "./pdf-files.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type GhostscriptDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;

const compressionPresets = {
  light: { imageDpi: 200, monoDpi: 600 },
  balanced: { imageDpi: 150, monoDpi: 300 },
  strong: { imageDpi: 96, monoDpi: 200 },
} satisfies Record<
  DocumentCompressionLevel,
  { imageDpi: number; monoDpi: number }
>;

export class GhostscriptProvider {
  readonly config: GhostscriptConfig;
  private readonly dependencies: GhostscriptDependencies;

  constructor(
    config: Partial<GhostscriptConfig> = {},
    dependencies: Partial<GhostscriptDependencies> = {},
  ) {
    this.config = {
      binary: config.binary?.trim() || defaultGhostscriptConfig.binary,
      timeoutMs: config.timeoutMs ?? defaultGhostscriptConfig.timeoutMs,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async compress(request: CompressPdfRequest): Promise<CompressPdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const level = validateCompressionLevel(request.level ?? "balanced");
    const prepared = await preparePdfOutput(input.path, request, "compressed");

    try {
      const binary = this.resolveBinary();
      await this.execute(
        binary,
        buildCompressionArgs(
          input.path,
          prepared.temporaryPath,
          compressionPresets[level],
        ),
        "Ghostscript compression",
      );
      const sizeBytes = await validatePdfOutput(prepared.temporaryPath);

      if (sizeBytes >= input.sizeBytes) {
        throw new Error(
          "Ghostscript compression did not produce a smaller file",
        );
      }

      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "ghostscript",
        operation: "compress",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        level,
        inputSizeBytes: input.sizeBytes,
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
        name: "ghostscript",
        ok: false,
        configuredBinary,
        error: `executable not found: ${configuredBinary}`,
      };
    }

    try {
      const result = await this.dependencies.runProcess(
        resolvedPath,
        ["--version"],
        {
          maxOutputBytes: maxProcessOutputBytes,
          timeoutMs: doctorTimeoutMs,
        },
      );
      const version = firstLine(result.stdout || result.stderr);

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
        name: "ghostscript",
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

  private resolveBinary(): string {
    const resolved = this.dependencies.which(this.config.binary);

    if (!resolved) {
      throw new Error(
        `Ghostscript executable not found: ${this.config.binary}`,
      );
    }

    return resolved;
  }

  private async execute(
    binary: string,
    args: readonly string[],
    label: string,
  ): Promise<ProcessResult> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Error(`failed to start Ghostscript${reason}`);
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

function buildCompressionArgs(
  inputPath: string,
  outputPath: string,
  preset: { imageDpi: number; monoDpi: number },
): string[] {
  return [
    "-dSAFER",
    "-dBATCH",
    "-dNOPAUSE",
    "-q",
    "-sDEVICE=pdfwrite",
    "-dAutoRotatePages=/None",
    "-dDetectDuplicateImages=true",
    "-dCompressFonts=true",
    "-dCompressStreams=true",
    "-dWriteObjStms=true",
    "-dDownsampleColorImages=true",
    "-dColorImageDownsampleType=/Bicubic",
    `-dColorImageResolution=${preset.imageDpi}`,
    "-dDownsampleGrayImages=true",
    "-dGrayImageDownsampleType=/Bicubic",
    `-dGrayImageResolution=${preset.imageDpi}`,
    "-dDownsampleMonoImages=true",
    "-dMonoImageDownsampleType=/Subsample",
    `-dMonoImageResolution=${preset.monoDpi}`,
    `-sOutputFile=${outputPath}`,
    inputPath,
  ];
}

function validateCompressionLevel(
  value: DocumentCompressionLevel,
): DocumentCompressionLevel {
  if (!documentCompressionLevels.includes(value)) {
    throw new TypeError(
      `PDF compression level must be one of: ${documentCompressionLevels.join(", ")}`,
    );
  }

  return value;
}

function diagnosticFailure(
  configuredBinary: string,
  resolvedPath: string,
  error: string,
  version?: string,
): DocumentToolDiagnostic {
  return {
    name: "ghostscript",
    ok: false,
    configuredBinary,
    resolvedPath,
    ...(version ? { version } : {}),
    error,
  };
}

function firstLine(value: string): string | undefined {
  return value.trim().split(/\r?\n/, 1)[0] || undefined;
}
