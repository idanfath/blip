import { mkdir } from "node:fs/promises";
import { basename, isAbsolute, resolve } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult, RunProcessOptions } from "@src/shared/process/types.ts";
import type { YtDlpConfig } from "../config.ts";
import { defaultYtDlpConfig } from "../config.ts";
import { YtDlpNotFoundError, YtDlpProcessError } from "../errors.ts";
import type {
  YtDlpDiagnostic,
  YtDlpDownloadRequest,
  YtDlpDownloadResult,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type YtDlpDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;

export class YtDlpProvider {
  readonly config: YtDlpConfig;
  private readonly dependencies: YtDlpDependencies;

  constructor(
    config: YtDlpConfig = defaultYtDlpConfig,
    dependencies: Partial<YtDlpDependencies> = {},
  ) {
    this.config = { ...config };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async download(request: YtDlpDownloadRequest): Promise<YtDlpDownloadResult> {
    const url = request.url.trim();

    if (!url) {
      throw new TypeError("download URL is required");
    }

    const outputTemplate = request.outputTemplate
      ? validateOutputTemplate(request.outputTemplate)
      : undefined;
    const binary = this.resolveBinary();
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);

    await mkdir(outputDir, { recursive: true });

    const args = [
      "--ignore-config",
      "--no-playlist",
      "--no-js-runtimes",
      "--js-runtimes",
      "bun",
      "--paths",
      outputDir,
      "--print",
      "after_move:filepath",
      "--no-simulate",
    ];

    if (outputTemplate) {
      args.push("--output", outputTemplate);
    }

    args.push(url);

    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new YtDlpProcessError(`failed to start yt-dlp${reason}`);
    }

    if (result.timedOut) {
      throw new YtDlpProcessError(
        `yt-dlp timed out after ${this.config.timeoutMs}ms`,
        result.exitCode,
        result.stderr,
      );
    }

    if (result.exitCode !== 0) {
      throw new YtDlpProcessError(
        `yt-dlp failed with exit code ${result.exitCode}`,
        result.exitCode,
        result.stderr,
      );
    }

    const outputPaths = result.stdout
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => resolve(value));

    if (outputPaths.length === 0) {
      throw new YtDlpProcessError(
        "yt-dlp completed without reporting an output path",
        result.exitCode,
        result.stderr,
      );
    }

    return {
      provider: "yt-dlp",
      outputDir,
      outputPaths,
      durationMs: result.durationMs,
    };
  }

  async diagnose(): Promise<YtDlpDiagnostic> {
    const warnings = this.collectWarnings();
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      return {
        name: "yt-dlp",
        ok: false,
        configuredBinary: this.config.binary,
        error: `executable not found: ${this.config.binary}`,
        warnings,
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
          name: "yt-dlp",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: `version check timed out after ${doctorTimeoutMs}ms`,
          warnings,
        };
      }

      if (result.exitCode !== 0) {
        return {
          name: "yt-dlp",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: result.stderr.trim() || `exited with code ${result.exitCode}`,
          warnings,
        };
      }

      return {
        name: "yt-dlp",
        ok: true,
        configuredBinary: this.config.binary,
        resolvedPath,
        version: firstLine(result.stdout),
        warnings,
      };
    } catch (error) {
      return {
        name: "yt-dlp",
        ok: false,
        configuredBinary: this.config.binary,
        resolvedPath,
        error: error instanceof Error ? error.message : "version check failed",
        warnings,
      };
    }
  }

  private resolveBinary(): string {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      throw new YtDlpNotFoundError(this.config.binary);
    }

    return resolvedPath;
  }

  private collectWarnings(): string[] {
    const warnings: string[] = [];

    if (!this.dependencies.which("ffmpeg")) {
      warnings.push("ffmpeg not found; format merging and post-processing may be limited");
    }

    if (!this.dependencies.which("ffprobe")) {
      warnings.push("ffprobe not found; media inspection may be limited");
    }

    return warnings;
  }
}

function validateOutputTemplate(outputTemplate: string): string {
  const value = outputTemplate.trim();

  if (
    !value ||
    value === "." ||
    value === ".." ||
    value === "-" ||
    isAbsolute(value) ||
    basename(value) !== value ||
    value.includes("\\")
  ) {
    throw new TypeError("output template must be a file name template without a path");
  }

  return value;
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
