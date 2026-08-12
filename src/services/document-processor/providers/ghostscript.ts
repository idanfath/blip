import { open, readdir, rm, stat } from "node:fs/promises";
import { extname, join } from "node:path";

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
  pdfRenderFormats,
  type PdfRenderFormat,
  type RenderPdfRequest,
  type RenderPdfResult,
} from "../types.ts";
import {
  commitPdfOutput,
  commitPdfOutputDirectory,
  finalOutputPaths,
  preparePdfOutput,
  preparePdfOutputDirectory,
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
const defaultRenderDpi = 150;
const defaultJpegQuality = 90;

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

  async render(request: RenderPdfRequest): Promise<RenderPdfResult> {
    const startedAt = performance.now();
    const input = await validatePdfInput(request.inputPath);
    const format = validateRenderFormat(request.format ?? "png");
    const dpi = validateRenderDpi(request.dpi ?? defaultRenderDpi);
    const quality = validateRenderQuality(format, request.quality);
    const pages = validatePageList(request.pages);
    const prepared = await preparePdfOutputDirectory(
      input.path,
      request.outputDir,
      "rendered",
    );
    const extension = format === "jpeg" ? ".jpg" : ".png";
    const outputTemplate = join(prepared.temporaryDir, `page-%03d${extension}`);

    try {
      const binary = this.resolveBinary();
      await this.execute(
        binary,
        buildRenderArgs(
          input.path,
          outputTemplate,
          format,
          dpi,
          quality,
          pages,
        ),
        "Ghostscript rendering",
      );
      const temporaryPaths = await validateRenderedOutputs(
        prepared.temporaryDir,
        format,
      );
      await commitPdfOutputDirectory(prepared);

      return {
        provider: "ghostscript",
        operation: "render",
        inputPath: input.path,
        outputDir: prepared.outputDir,
        outputPaths: finalOutputPaths(temporaryPaths, prepared.outputDir),
        format,
        dpi,
        ...(quality !== undefined ? { quality } : {}),
        ...(pages ? { pages } : {}),
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryDir, { recursive: true, force: true });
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

function buildRenderArgs(
  inputPath: string,
  outputTemplate: string,
  format: PdfRenderFormat,
  dpi: number,
  quality: number | undefined,
  pages: string | undefined,
): string[] {
  return [
    "-dSAFER",
    "-dBATCH",
    "-dNOPAUSE",
    "-q",
    `-sDEVICE=${format === "jpeg" ? "jpeg" : "png16m"}`,
    `-r${dpi}`,
    "-dTextAlphaBits=4",
    "-dGraphicsAlphaBits=4",
    ...(quality !== undefined ? [`-dJPEGQ=${quality}`] : []),
    ...(pages ? [`-sPageList=${pages}`] : []),
    `-sOutputFile=${outputTemplate}`,
    inputPath,
  ];
}

function validateRenderFormat(value: PdfRenderFormat): PdfRenderFormat {
  if (!pdfRenderFormats.includes(value)) {
    throw new TypeError(
      `PDF render format must be one of: ${pdfRenderFormats.join(", ")}`,
    );
  }

  return value;
}

function validateRenderDpi(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1200) {
    throw new TypeError("PDF render DPI must be an integer between 1 and 1200");
  }

  return value;
}

function validateRenderQuality(
  format: PdfRenderFormat,
  value: number | undefined,
): number | undefined {
  if (format === "png") {
    if (value !== undefined) {
      throw new TypeError("PDF render quality is supported only for JPEG");
    }
    return undefined;
  }

  const quality = value ?? defaultJpegQuality;

  if (!Number.isSafeInteger(quality) || quality < 1 || quality > 100) {
    throw new TypeError(
      "PDF render JPEG quality must be an integer from 1 to 100",
    );
  }

  return quality;
}

function validatePageList(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const pages = value.trim();

  if (!pages) {
    throw new TypeError("PDF render page selection must not be empty");
  }

  if (pages.includes("\0")) {
    throw new TypeError(
      "PDF render page selection contains invalid characters",
    );
  }

  return pages;
}

async function validateRenderedOutputs(
  directory: string,
  format: PdfRenderFormat,
): Promise<string[]> {
  const expectedExtension = format === "jpeg" ? ".jpg" : ".png";
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter(
      (entry) =>
        entry.isFile() &&
        extname(entry.name).toLowerCase() === expectedExtension,
    )
    .sort((left, right) => left.name.localeCompare(right.name));

  if (entries.length === 0) {
    throw new Error("Ghostscript rendering produced no image files");
  }

  const paths = entries.map((entry) => join(directory, entry.name));

  for (const path of paths) {
    await validateRenderedImage(path, format);
  }

  return paths;
}

async function validateRenderedImage(
  path: string,
  format: PdfRenderFormat,
): Promise<void> {
  const metadata = await stat(path);

  if (!metadata.isFile() || metadata.size === 0) {
    throw new Error("Ghostscript rendering produced an empty image file");
  }

  const handle = await open(path, "r");

  try {
    const expected =
      format === "png"
        ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        : Buffer.from([0xff, 0xd8, 0xff]);
    const bytes = Buffer.alloc(expected.length);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);

    if (bytesRead !== expected.length || !bytes.equals(expected)) {
      throw new Error(
        `Ghostscript produced an invalid ${format.toUpperCase()} image`,
      );
    }
  } finally {
    await handle.close();
  }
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
