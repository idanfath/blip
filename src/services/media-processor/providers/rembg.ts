import { randomUUID } from "node:crypto";
import {
  constants,
  copyFile,
  mkdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { basename, dirname, extname, join, parse, resolve } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult, RunProcessOptions } from "@src/shared/process/types.ts";

import {
  rembgModels,
  type ImageBackgroundRemover,
  type RembgDiagnostic,
  type RembgModel,
  type RemoveImageBackgroundRequest,
  type RemoveImageBackgroundResult,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type RembgDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

type RembgProviderOptions = {
  binary?: string;
};

type ResolvedDestination = {
  outputPath: string;
  replaceSamePath: boolean;
  removeSourceAfterWrite: boolean;
};

const doctorTimeoutMs = 5000;
const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

export class RembgProvider implements ImageBackgroundRemover {
  readonly binary: string;
  private readonly dependencies: RembgDependencies;

  constructor(
    options: RembgProviderOptions = {},
    dependencies: Partial<RembgDependencies> = {},
  ) {
    this.binary = options.binary?.trim() || "rembg";
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async removeBackground(
    request: RemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult> {
    validateDestination(request);
    const inputPath = await validateInputPath(request.inputPath);
    const model = validateModel(request.model);
    const destination = resolveDestination(inputPath, request);
    validatePngOutputPath(destination.outputPath);
    await validateDestinationAvailability(destination, request.overwrite === true);

    const binary = this.resolveBinary();
    await mkdir(dirname(destination.outputPath), { recursive: true });
    const temporaryPath = createTemporaryOutputPath(destination.outputPath);
    const args = ["i"];

    if (model) {
      args.push("-m", model);
    }

    args.push(inputPath, temporaryPath);

    try {
      let result: ProcessResult;

      try {
        result = await this.dependencies.runProcess(binary, args);
      } catch (error) {
        const reason = error instanceof Error ? `: ${error.message}` : "";
        throw new Error(`failed to start rembg${reason}`);
      }

      if (result.timedOut) {
        throw new Error("rembg background removal timed out");
      }

      if (result.exitCode !== 0) {
        throw new Error(`rembg failed with exit code ${result.exitCode}`);
      }

      const sizeBytes = await validatePngOutput(temporaryPath);
      await commitOutput(
        temporaryPath,
        inputPath,
        destination,
        request.overwrite === true,
      );

      return {
        provider: "rembg",
        operation: "removeBackground",
        inputPath,
        outputPath: destination.outputPath,
        format: "png",
        ...(model ? { model } : {}),
        sizeBytes,
        durationMs: result.durationMs,
      };
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }

  async diagnose(): Promise<RembgDiagnostic> {
    const resolvedPath = this.dependencies.which(this.binary);

    if (!resolvedPath) {
      return {
        name: "rembg",
        ok: false,
        configuredBinary: this.binary,
        error: `executable not found: ${this.binary}`,
      };
    }

    try {
      const result = await this.dependencies.runProcess(
        resolvedPath,
        ["--version"],
        { timeoutMs: doctorTimeoutMs },
      );

      if (result.timedOut) {
        return {
          name: "rembg",
          ok: false,
          configuredBinary: this.binary,
          resolvedPath,
          error: `version check timed out after ${doctorTimeoutMs}ms`,
        };
      }

      if (result.exitCode !== 0) {
        return {
          name: "rembg",
          ok: false,
          configuredBinary: this.binary,
          resolvedPath,
          error: result.stderr.trim() || `exited with code ${result.exitCode}`,
        };
      }

      return {
        name: "rembg",
        ok: true,
        configuredBinary: this.binary,
        resolvedPath,
        version: firstLine(result.stdout),
      };
    } catch (error) {
      return {
        name: "rembg",
        ok: false,
        configuredBinary: this.binary,
        resolvedPath,
        error: error instanceof Error ? error.message : "version check failed",
      };
    }
  }

  private resolveBinary(): string {
    const resolvedPath = this.dependencies.which(this.binary);

    if (!resolvedPath) {
      throw new Error(`rembg executable was not found: ${this.binary}`);
    }

    return resolvedPath;
  }
}

function validateDestination(request: RemoveImageBackgroundRequest): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("image output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("image overwrite requires an explicit output path");
  }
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

function validateModel(value: RembgModel | undefined): RembgModel | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!(rembgModels as readonly string[]).includes(value)) {
    throw new TypeError(`rembg model must be one of: ${rembgModels.join(", ")}`);
  }

  return value;
}

function resolveDestination(
  inputPath: string,
  request: RemoveImageBackgroundRequest,
): ResolvedDestination {
  if (request.outputPath !== undefined) {
    const trimmed = request.outputPath.trim();

    if (!trimmed) {
      throw new TypeError("image output path must not be empty");
    }

    const outputPath = resolve(trimmed);

    if (outputPath === inputPath) {
      throw new TypeError("use replace to replace the input image");
    }

    return {
      outputPath,
      replaceSamePath: false,
      removeSourceAfterWrite: false,
    };
  }

  const parts = parse(inputPath);

  if (request.replace === true) {
    if (parts.ext.toLowerCase() === ".png") {
      return {
        outputPath: inputPath,
        replaceSamePath: true,
        removeSourceAfterWrite: false,
      };
    }

    return {
      outputPath: join(parts.dir, `${parts.name}.png`),
      replaceSamePath: false,
      removeSourceAfterWrite: true,
    };
  }

  return {
    outputPath: join(parts.dir, `${parts.name}-rmbg.png`),
    replaceSamePath: false,
    removeSourceAfterWrite: false,
  };
}

function validatePngOutputPath(outputPath: string): void {
  if (extname(outputPath).toLowerCase() !== ".png") {
    throw new TypeError("rembg output path must use the .png extension");
  }
}

async function validateDestinationAvailability(
  destination: ResolvedDestination,
  overwrite: boolean,
): Promise<void> {
  if (destination.replaceSamePath || overwrite) {
    return;
  }

  try {
    await stat(destination.outputPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }

    throw error;
  }

  throw new Error(`image output file already exists: ${destination.outputPath}`);
}

function createTemporaryOutputPath(outputPath: string): string {
  return join(
    dirname(outputPath),
    `.${basename(outputPath)}.${randomUUID()}.blip-rmbg.png`,
  );
}

async function validatePngOutput(path: string): Promise<number> {
  let metadata;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error("rembg did not produce an output image");
  }

  if (!metadata.isFile() || metadata.size < pngSignature.byteLength) {
    throw new Error("rembg did not produce a valid PNG image");
  }

  const signature = new Uint8Array(
    await Bun.file(path).slice(0, pngSignature.byteLength).arrayBuffer(),
  );

  if (!signature.every((byte, index) => byte === pngSignature[index])) {
    throw new Error("rembg did not produce a valid PNG image");
  }

  return metadata.size;
}

async function commitOutput(
  temporaryPath: string,
  inputPath: string,
  destination: ResolvedDestination,
  overwrite: boolean,
): Promise<void> {
  if (destination.replaceSamePath) {
    await rename(temporaryPath, inputPath);
    return;
  }

  try {
    await copyFile(
      temporaryPath,
      destination.outputPath,
      overwrite ? 0 : constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`image output file already exists: ${destination.outputPath}`);
    }

    throw error;
  }

  if (destination.removeSourceAfterWrite) {
    await rm(inputPath);
  }
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
