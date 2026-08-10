import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import {
  rembgModels,
  type ImageBackgroundRemover,
  type RembgDiagnostic,
  type RembgModel,
  type ProviderRemoveImageBackgroundRequest,
  type RemoveImageBackgroundResult,
} from "../types.ts";
import {
  commitBackgroundRemovalOutput,
  prepareBackgroundRemovalOutput,
  removeTemporaryBackgroundOutput,
  validatePngOutput,
} from "./background-removal-output.ts";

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

const doctorTimeoutMs = 5000;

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
    request: ProviderRemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult> {
    const model = validateModel(request.model);
    const prepared = await prepareBackgroundRemovalOutput(request);
    const binary = this.resolveBinary();
    const args = ["i"];

    if (model) {
      args.push("-m", model);
    }

    args.push(prepared.inputPath, prepared.temporaryPath);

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

      const sizeBytes = await validatePngOutput(
        prepared.temporaryPath,
        "rembg",
      );
      await commitBackgroundRemovalOutput(prepared, request.overwrite === true);

      return {
        provider: "rembg",
        operation: "removeBackground",
        inputPath: prepared.inputPath,
        outputPath: prepared.outputPath,
        format: "png",
        ...(model ? { model } : {}),
        sizeBytes,
        durationMs: result.durationMs,
      };
    } finally {
      await removeTemporaryBackgroundOutput(prepared);
    }
  }

  isAvailable(): boolean {
    return this.dependencies.which(this.binary) !== null;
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

function validateModel(value: RembgModel | undefined): RembgModel | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!(rembgModels as readonly string[]).includes(value)) {
    throw new TypeError(
      `rembg model must be one of: ${rembgModels.join(", ")}`,
    );
  }

  return value;
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
