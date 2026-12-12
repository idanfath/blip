import type { Stats } from "node:fs";
import { mkdtemp, mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, extname, join, parse, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import { defaultLibreOfficeConfig, type LibreOfficeConfig } from "../config.ts";
import {
  officeDocumentFormats,
  type ConvertOfficeDocumentRequest,
  type ConvertOfficeDocumentResult,
  type DocumentToolDiagnostic,
  type OfficeDocumentFormat,
} from "../types.ts";
import {
  commitPdfOutput,
  prepareExplicitPdfOutput,
  validatePdfOutput,
} from "./pdf-files.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type LibreOfficeDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;

export class LibreOfficeProvider {
  readonly config: LibreOfficeConfig;
  private readonly dependencies: LibreOfficeDependencies;

  constructor(
    config: Partial<LibreOfficeConfig> = {},
    dependencies: Partial<LibreOfficeDependencies> = {},
  ) {
    this.config = {
      binary: config.binary?.trim() || defaultLibreOfficeConfig.binary,
      timeoutMs: config.timeoutMs ?? defaultLibreOfficeConfig.timeoutMs,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async convertToPdf(
    request: ConvertOfficeDocumentRequest,
  ): Promise<ConvertOfficeDocumentResult> {
    const startedAt = performance.now();
    const input = await validateOfficeInput(request.inputPath);
    const outputPath = resolveOfficeOutputPath(input.path, request.outputPath);

    if (request.overwrite === true && request.outputPath === undefined) {
      throw new TypeError("office overwrite requires an explicit output path");
    }

    const prepared = await prepareExplicitPdfOutput(
      outputPath,
      request.overwrite,
    );
    const temporaryRoot = await mkdtemp(
      join(dirname(prepared.outputPath), ".blip-libreoffice-"),
    );
    const conversionDir = join(temporaryRoot, "output");
    const profileDir = join(temporaryRoot, "profile");
    const convertedPath = join(conversionDir, `${parse(input.path).name}.pdf`);

    try {
      await Promise.all([mkdir(conversionDir), mkdir(profileDir)]);
      const binary = this.resolveBinary();
      await this.execute(binary, [
        `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
        "--headless",
        "--nologo",
        "--nodefault",
        "--norestore",
        "--convert-to",
        "pdf",
        "--outdir",
        conversionDir,
        input.path,
      ]);
      const sizeBytes = await validatePdfOutput(convertedPath);
      await rename(convertedPath, prepared.temporaryPath);
      await commitPdfOutput(prepared, request.overwrite === true);

      return {
        provider: "libreoffice",
        operation: "convert",
        inputPath: input.path,
        inputFormat: input.format,
        outputPath: prepared.outputPath,
        format: "pdf",
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await Promise.all([
        rm(temporaryRoot, { recursive: true, force: true }),
        rm(prepared.temporaryPath, { force: true }),
      ]);
    }
  }

  async diagnose(): Promise<DocumentToolDiagnostic> {
    const configuredBinary = this.config.binary;
    const resolvedPath = this.dependencies.which(configuredBinary);

    if (!resolvedPath) {
      return {
        name: "libreoffice",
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
        name: "libreoffice",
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
        `LibreOffice executable not found: ${this.config.binary}`,
      );
    }

    return resolved;
  }

  private async execute(
    binary: string,
    args: readonly string[],
  ): Promise<void> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Error(`failed to start LibreOffice${reason}`);
    }

    if (result.timedOut) {
      throw new Error("LibreOffice conversion timed out");
    }

    if (result.exitCode !== 0) {
      const detail = firstLine(result.stderr || result.stdout);
      throw new Error(
        `LibreOffice conversion failed with exit code ${result.exitCode}${detail ? `: ${detail}` : ""}`,
      );
    }
  }
}

async function validateOfficeInput(
  inputPath: string,
): Promise<{ path: string; format: OfficeDocumentFormat }> {
  const trimmed = inputPath.trim();

  if (!trimmed || trimmed.includes("\0")) {
    throw new TypeError("office input path must not be empty");
  }

  const path = resolve(trimmed);
  const extension = extname(path).toLowerCase().slice(1);

  if (!officeDocumentFormats.includes(extension as OfficeDocumentFormat)) {
    throw new TypeError(
      `office input must use one of: ${officeDocumentFormats.join(", ")}`,
    );
  }

  let metadata: Stats;
  try {
    metadata = await stat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`office input file not found: ${path}`);
    }
    throw error;
  }

  if (!metadata.isFile() || metadata.size === 0) {
    throw new TypeError(`office input must be a non-empty file: ${path}`);
  }

  return { path, format: extension as OfficeDocumentFormat };
}

function resolveOfficeOutputPath(
  inputPath: string,
  outputPath?: string,
): string {
  if (outputPath !== undefined) {
    return outputPath;
  }

  const parts = parse(inputPath);
  return join(parts.dir, `${parts.name}.pdf`);
}

function diagnosticFailure(
  configuredBinary: string,
  resolvedPath: string,
  error: string,
  version?: string,
): DocumentToolDiagnostic {
  return {
    name: "libreoffice",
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
