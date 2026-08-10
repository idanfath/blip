import {
  constants,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, extname, join, parse, resolve } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import { defaultLibheifConfig, type LibheifConfig } from "../config.ts";
import type {
  ConvertImageRequest,
  HeicConverter,
  ImageConvertFormat,
  ImageTransformResult,
  LibheifDiagnostic,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type LibheifDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

type PreparedOutput = {
  inputPath: string;
  outputPath: string;
  removeSourceAfterWrite: boolean;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 64 * 1024;
const minimumVersion = [1, 21, 2] as const;
const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const heicBrands = new Set(["heic", "heix", "heim", "heis"]);

export class LibheifHeicProvider implements HeicConverter {
  readonly config: LibheifConfig;
  private readonly dependencies: LibheifDependencies;

  constructor(
    config: Partial<LibheifConfig> = {},
    dependencies: Partial<LibheifDependencies> = {},
  ) {
    this.config = {
      decoderBinary:
        config.decoderBinary?.trim() || defaultLibheifConfig.decoderBinary,
      encoderBinary:
        config.encoderBinary?.trim() || defaultLibheifConfig.encoderBinary,
      timeoutMs: config.timeoutMs ?? defaultLibheifConfig.timeoutMs,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async convert(request: ConvertImageRequest): Promise<ImageTransformResult> {
    const quality = validateQuality(request.quality);
    const inputPath = await validateInputPath(request.inputPath);
    const inputFormat = formatForExtension(extname(inputPath));
    validateConversion(inputFormat, request.format, quality);
    await validateImageFile(inputPath, inputFormat!, "image input");

    const prepared = await prepareOutput({ ...request, inputPath });
    const decoding = inputFormat === "heic";
    const binary = this.resolveBinary(
      decoding ? this.config.decoderBinary : this.config.encoderBinary,
      decoding ? "decoder" : "encoder",
    );
    const temporaryDirectory = await mkdtemp(join(tmpdir(), "blip-libheif-"));
    const requestedTemporaryPath = join(
      temporaryDirectory,
      `output${extensionForFormat(request.format)}`,
    );

    try {
      const args = decoding
        ? buildDecoderArgs(
            inputPath,
            requestedTemporaryPath,
            request.format,
            quality,
          )
        : buildEncoderArgs(inputPath, requestedTemporaryPath, quality);
      const result = await this.execute(
        binary,
        args,
        decoding ? "decoder" : "encoder",
      );
      const outputPath = await findSingleOutput(
        temporaryDirectory,
        request.format,
      );
      const sizeBytes = await validateImageFile(
        outputPath,
        request.format,
        "libheif output",
      );

      await commitOutput(prepared, outputPath, request.overwrite === true);

      return {
        provider: "libheif",
        operation: "convert",
        inputPath,
        outputPath: prepared.outputPath,
        format: request.format,
        sizeBytes,
        durationMs: result.durationMs,
      };
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }

  async diagnose(): Promise<LibheifDiagnostic[]> {
    return Promise.all([
      this.diagnoseTool(
        "libheif-decoder",
        this.config.decoderBinary,
        "--list-decoders",
        "decoders",
      ),
      this.diagnoseTool(
        "libheif-encoder",
        this.config.encoderBinary,
        "--list-encoders",
        "encoders",
      ),
    ]);
  }

  private async execute(
    binary: string,
    args: readonly string[],
    role: "decoder" | "encoder",
  ): Promise<ProcessResult> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Error(`failed to start libheif ${role}${reason}`);
    }

    if (result.timedOut) {
      throw new Error(`libheif ${role} timed out`);
    }

    if (result.exitCode !== 0) {
      throw new Error(
        `libheif ${role} failed with exit code ${result.exitCode}`,
      );
    }

    return result;
  }

  private async diagnoseTool(
    name: LibheifDiagnostic["name"],
    configuredBinary: string,
    capabilityFlag: "--list-decoders" | "--list-encoders",
    capabilityName: "decoders" | "encoders",
  ): Promise<LibheifDiagnostic> {
    const resolvedPath = this.dependencies.which(configuredBinary);

    if (!resolvedPath) {
      return {
        name,
        ok: false,
        configuredBinary,
        error: `executable not found: ${configuredBinary}`,
      };
    }

    try {
      const options = {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: doctorTimeoutMs,
      };
      const versionResult = await this.dependencies.runProcess(
        resolvedPath,
        ["--version"],
        options,
      );
      const version = firstLine(versionResult.stdout || versionResult.stderr);

      if (versionResult.timedOut) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          `version check timed out after ${doctorTimeoutMs}ms`,
        );
      }

      if (versionResult.exitCode !== 0) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          `version check exited with code ${versionResult.exitCode}`,
        );
      }

      if (!isSupportedVersion(version)) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          "libheif 1.21.2 or newer is required",
          version,
        );
      }

      const capabilityResult = await this.dependencies.runProcess(
        resolvedPath,
        [capabilityFlag],
        options,
      );

      if (capabilityResult.timedOut || capabilityResult.exitCode !== 0) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          `HEIC capability check failed for ${capabilityName}`,
          version,
        );
      }

      const capabilityOutput = `${capabilityResult.stdout}\n${capabilityResult.stderr}`;

      if (!hasHeicCapability(capabilityOutput, capabilityName)) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          `no HEIC ${capabilityName.slice(0, -1)} is available`,
          version,
        );
      }

      return {
        name,
        ok: true,
        configuredBinary,
        resolvedPath,
        ...(version ? { version } : {}),
      };
    } catch (error) {
      return diagnosticFailure(
        name,
        configuredBinary,
        resolvedPath,
        error instanceof Error ? error.message : "diagnostic failed",
      );
    }
  }

  private resolveBinary(binary: string, role: "decoder" | "encoder"): string {
    const resolvedPath = this.dependencies.which(binary);

    if (!resolvedPath) {
      throw new Error(`libheif ${role} executable was not found: ${binary}`);
    }

    return resolvedPath;
  }
}

function buildDecoderArgs(
  inputPath: string,
  outputPath: string,
  format: ImageConvertFormat,
  quality: number | undefined,
): string[] {
  const args = ["--quiet"];

  if (format === "jpeg" && quality !== undefined) {
    args.push("-q", String(quality));
  }

  args.push(inputPath, outputPath);
  return args;
}

function buildEncoderArgs(
  inputPath: string,
  outputPath: string,
  quality: number | undefined,
): string[] {
  const args = ["--hevc"];

  if (quality !== undefined) {
    args.push("-q", String(quality));
  }

  args.push("-o", outputPath, inputPath);
  return args;
}

function validateConversion(
  inputFormat: ImageConvertFormat | undefined,
  outputFormat: ImageConvertFormat,
  quality: number | undefined,
): void {
  const decoding =
    inputFormat === "heic" &&
    (outputFormat === "jpeg" || outputFormat === "png");
  const encoding =
    (inputFormat === "jpeg" || inputFormat === "png") &&
    outputFormat === "heic";

  if (!decoding && !encoding) {
    throw new TypeError(
      "HEIC conversion supports only HEIC to JPEG/PNG and JPEG/PNG to HEIC",
    );
  }

  if (
    inputFormat === "heic" &&
    outputFormat === "png" &&
    quality !== undefined
  ) {
    throw new TypeError(
      "image quality is not supported for HEIC to PNG conversion",
    );
  }
}

function validateQuality(value: number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new TypeError("image quality must be an integer from 1 to 100");
  }

  return value;
}

async function validateInputPath(value: string): Promise<string> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("image input path must not be empty");
  }

  const inputPath = resolve(trimmed);
  let metadata;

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

async function prepareOutput(
  request: ConvertImageRequest & { inputPath: string },
): Promise<PreparedOutput> {
  validateDestination(request);
  const outputPath = resolveOutputPath(request);
  validateOutputExtension(outputPath, request.format);

  if (outputPath === request.inputPath) {
    throw new TypeError("use replace to replace the input image");
  }

  if (request.overwrite !== true) {
    await ensureDestinationAvailable(outputPath);
  }

  await mkdir(dirname(outputPath), { recursive: true });
  return {
    inputPath: request.inputPath,
    outputPath,
    removeSourceAfterWrite: request.replace === true,
  };
}

function validateDestination(request: ConvertImageRequest): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("image output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("image overwrite requires an explicit output path");
  }
}

function resolveOutputPath(
  request: ConvertImageRequest & { inputPath: string },
): string {
  if (request.outputPath !== undefined) {
    const trimmed = request.outputPath.trim();

    if (!trimmed) {
      throw new TypeError("image output path must not be empty");
    }

    return resolve(trimmed);
  }

  const parts = parse(request.inputPath);
  return join(parts.dir, `${parts.name}${extensionForFormat(request.format)}`);
}

async function ensureDestinationAvailable(outputPath: string): Promise<void> {
  try {
    await stat(outputPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }

    throw error;
  }

  throw new Error(`image output file already exists: ${outputPath}`);
}

async function findSingleOutput(
  directory: string,
  format: ImageConvertFormat,
): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const outputs = entries
    .filter(
      (entry) =>
        entry.isFile() && formatForExtension(extname(entry.name)) === format,
    )
    .map((entry) => join(directory, entry.name));

  if (outputs.length === 0) {
    throw new Error("libheif did not produce an output image");
  }

  if (outputs.length > 1) {
    throw new Error(
      "libheif produced multiple images; multi-image HEIC is not supported",
    );
  }

  return outputs[0]!;
}

async function commitOutput(
  prepared: PreparedOutput,
  temporaryPath: string,
  overwrite: boolean,
): Promise<void> {
  try {
    await copyFile(
      temporaryPath,
      prepared.outputPath,
      overwrite ? 0 : constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(
        `image output file already exists: ${prepared.outputPath}`,
      );
    }

    throw error;
  }

  if (prepared.removeSourceAfterWrite) {
    await rm(prepared.inputPath);
  }
}

async function validateImageFile(
  path: string,
  format: ImageConvertFormat,
  label: string,
): Promise<number> {
  const metadata = await stat(path).catch(() => undefined);

  if (!metadata?.isFile() || metadata.size === 0) {
    throw new Error(`${label} is not a valid ${format.toUpperCase()} image`);
  }

  const valid =
    format === "png"
      ? await hasPngSignature(path)
      : format === "jpeg"
        ? await hasJpegSignature(path)
        : format === "heic"
          ? await hasHeicBrand(path)
          : false;

  if (!valid) {
    throw new Error(`${label} is not a valid ${format.toUpperCase()} image`);
  }

  return metadata.size;
}

async function hasPngSignature(path: string): Promise<boolean> {
  const bytes = await readBytes(path, 0, pngSignature.byteLength);
  return (
    bytes.byteLength === pngSignature.byteLength &&
    pngSignature.every((byte, index) => bytes[index] === byte)
  );
}

async function hasJpegSignature(path: string): Promise<boolean> {
  const bytes = await readBytes(path, 0, 3);
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
}

async function hasHeicBrand(path: string): Promise<boolean> {
  const bytes = await readBytes(path, 0, 4096);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;

  while (offset + 8 <= bytes.byteLength) {
    const size = view.getUint32(offset);
    const type = ascii(bytes, offset + 4);

    if (size < 8 || offset + size > bytes.byteLength) {
      return false;
    }

    if (type === "ftyp") {
      if (size < 16) {
        return false;
      }

      if (heicBrands.has(ascii(bytes, offset + 8))) {
        return true;
      }

      for (let index = offset + 16; index + 4 <= offset + size; index += 4) {
        if (heicBrands.has(ascii(bytes, index))) {
          return true;
        }
      }

      return false;
    }

    offset += size;
  }

  return false;
}

async function readBytes(
  path: string,
  start: number,
  end: number,
): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(path).slice(start, end).arrayBuffer());
}

function ascii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function validateOutputExtension(
  outputPath: string,
  format: ImageConvertFormat,
): void {
  if (formatForExtension(extname(outputPath)) !== format) {
    throw new TypeError(
      `image output extension must match ${format}: ${extensionForFormat(format)}`,
    );
  }
}

function formatForExtension(extension: string): ImageConvertFormat | undefined {
  switch (extension.toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "jpeg";
    case ".png":
      return "png";
    case ".webp":
      return "webp";
    case ".avif":
      return "avif";
    case ".tif":
    case ".tiff":
      return "tiff";
    case ".heic":
      return "heic";
    default:
      return undefined;
  }
}

function extensionForFormat(format: ImageConvertFormat): string {
  return format === "jpeg"
    ? ".jpg"
    : format === "tiff"
      ? ".tiff"
      : `.${format}`;
}

function diagnosticFailure(
  name: LibheifDiagnostic["name"],
  configuredBinary: string,
  resolvedPath: string,
  error: string,
  version?: string,
): LibheifDiagnostic {
  return {
    name,
    ok: false,
    configuredBinary,
    resolvedPath,
    ...(version ? { version } : {}),
    error,
  };
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}

function isSupportedVersion(value: string | undefined): boolean {
  const match = value?.match(/\b(\d+)\.(\d+)\.(\d+)\b/);

  if (!match) {
    return false;
  }

  const version = match.slice(1, 4).map(Number);

  for (let index = 0; index < minimumVersion.length; index += 1) {
    if (version[index]! !== minimumVersion[index]!) {
      return version[index]! > minimumVersion[index]!;
    }
  }

  return true;
}

function hasHeicCapability(
  output: string,
  name: "decoders" | "encoders",
): boolean {
  const section = output.match(
    new RegExp(`^HEIC ${name}:\\s*\\r?\\n((?:\\s*-.*(?:\\r?\\n|$))+)`, "m"),
  );
  return section !== null;
}
