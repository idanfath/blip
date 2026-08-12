import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import { defaultMarkItDownConfig, type MarkItDownConfig } from "../config.ts";
import type {
  MarkItDownDocument,
  MarkItDownProviderRequest,
} from "../types.ts";
import { validateParseInputFile } from "../validation.ts";

const maxOutputBytes = 64 * 1024 * 1024;
const doctorTimeoutMs = 5000;

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type MarkItDownDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

export type MarkItDownDiagnostic = {
  name: "markitdown";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export class MarkItDownProvider {
  readonly config: MarkItDownConfig;
  private readonly dependencies: MarkItDownDependencies;

  constructor(
    config: Partial<MarkItDownConfig> = {},
    dependencies: Partial<MarkItDownDependencies> = {},
  ) {
    this.config = {
      ...defaultMarkItDownConfig,
      ...config,
      binary: config.binary?.trim() || defaultMarkItDownConfig.binary,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  isAvailable(): boolean {
    return this.dependencies.which(this.config.binary) !== null;
  }

  async parse(request: MarkItDownProviderRequest): Promise<MarkItDownDocument> {
    if (request.pages !== undefined) {
      throw new TypeError("MarkItDown does not support page selection");
    }

    if (request.extractImages === true) {
      throw new TypeError("MarkItDown does not extract embedded images");
    }

    const { path } = await validateParseInputFile(request.inputPath);
    const binary = this.resolveBinary();
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, [path], {
        maxOutputBytes,
        timeoutMs: this.config.timeoutMs,
        signal: request.signal,
      });
    } catch (error) {
      if (request.signal?.aborted) {
        throw new Error("MarkItDown parsing was cancelled");
      }
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Error(`failed to run MarkItDown${reason}`);
    }

    if (result.timedOut) {
      throw new Error("MarkItDown parsing timed out");
    }

    if (result.exitCode !== 0) {
      throw new Error(`MarkItDown failed with exit code ${result.exitCode}`);
    }

    const markdown = result.stdout.trim();

    if (!markdown) {
      throw new Error("MarkItDown returned empty Markdown");
    }

    return {
      provider: "markitdown",
      inputPath: path,
      pages: [],
      markdown,
      text: markdown,
      durationMs: result.durationMs,
    };
  }

  async diagnose(): Promise<MarkItDownDiagnostic> {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      return {
        name: "markitdown",
        ok: false,
        configuredBinary: this.config.binary,
        error: `executable not found: ${this.config.binary}`,
      };
    }

    try {
      const result = await this.dependencies.runProcess(
        resolvedPath,
        ["--version"],
        { timeoutMs: doctorTimeoutMs },
      );

      if (result.timedOut || result.exitCode !== 0) {
        return {
          name: "markitdown",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: result.timedOut
            ? `version check timed out after ${doctorTimeoutMs}ms`
            : `exited with code ${result.exitCode}`,
        };
      }

      return {
        name: "markitdown",
        ok: true,
        configuredBinary: this.config.binary,
        resolvedPath,
        version: firstLine(result.stdout || result.stderr),
      };
    } catch (error) {
      return {
        name: "markitdown",
        ok: false,
        configuredBinary: this.config.binary,
        resolvedPath,
        error: error instanceof Error ? error.message : "version check failed",
      };
    }
  }

  private resolveBinary(): string {
    const binary = this.dependencies.which(this.config.binary);

    if (!binary) {
      throw new Error(
        `MarkItDown executable was not found: ${this.config.binary}`,
      );
    }

    return binary;
  }
}

function firstLine(value: string): string | undefined {
  return value.split(/\r?\n/, 1)[0]?.trim() || undefined;
}
