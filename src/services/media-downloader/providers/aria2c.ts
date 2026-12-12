import { existsSync } from "node:fs";
import { link, mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

import { isFileExistsError } from "@src/shared/files/write-output-file.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";
import type { Aria2cConfig } from "../config.ts";
import { defaultAria2cConfig } from "../config.ts";
import { Aria2cNotFoundError, Aria2cProcessError } from "../errors.ts";
import type {
  Aria2cDiagnostic,
  Aria2cDownloadRequest,
  Aria2cDownloadResult,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type Aria2cDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;

export class Aria2cProvider {
  readonly config: Aria2cConfig;
  private readonly dependencies: Aria2cDependencies;

  constructor(
    config: Aria2cConfig = defaultAria2cConfig,
    dependencies: Partial<Aria2cDependencies> = {},
  ) {
    this.config = { ...config };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async download(
    request: Aria2cDownloadRequest,
  ): Promise<Aria2cDownloadResult> {
    const url = validateUrl(request.url);

    const fileName =
      request.fileName !== undefined
        ? validateFileName(request.fileName)
        : undefined;
    const binary = this.resolveBinary();
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);

    await mkdir(outputDir, { recursive: true });

    if (!fileName) {
      const { durationMs } = await this.execute(binary, url, outputDir);
      return { provider: "aria2c", outputDir, durationMs };
    }

    const outputPath = join(outputDir, fileName);
    const collision = `download output file already exists: ${outputPath}`;
    if (existsSync(outputPath)) throw new Error(collision);

    const stagingDir = await mkdtemp(join(outputDir, ".blip-aria2c-"));
    try {
      const { durationMs } = await this.execute(
        binary,
        url,
        stagingDir,
        fileName,
      );
      await link(join(stagingDir, fileName), outputPath);
      return { provider: "aria2c", outputDir, outputPath, durationMs };
    } catch (error) {
      if (isFileExistsError(error)) throw new Error(collision);
      throw error;
    } finally {
      await rm(stagingDir, { recursive: true, force: true });
    }
  }

  private async execute(
    binary: string,
    url: string,
    outputDir: string,
    fileName?: string,
  ): Promise<ProcessResult> {
    const args = [
      `--dir=${outputDir}`,
      "--summary-interval=0",
      "--console-log-level=notice",
    ];

    if (fileName) {
      args.push(`--out=${fileName}`);
    }

    args.push("--", url);

    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : "";
      throw new Aria2cProcessError(`failed to start aria2c${reason}`);
    }

    if (result.timedOut) {
      throw new Aria2cProcessError(
        `aria2c timed out after ${this.config.timeoutMs}ms`,
        result.exitCode,
        result.stderr,
      );
    }

    if (result.exitCode !== 0) {
      throw new Aria2cProcessError(
        `aria2c failed with exit code ${result.exitCode}`,
        result.exitCode,
        result.stderr,
      );
    }

    return result;
  }

  async diagnose(): Promise<Aria2cDiagnostic> {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      return {
        name: "aria2c",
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

      if (result.timedOut) {
        return {
          name: "aria2c",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: `version check timed out after ${doctorTimeoutMs}ms`,
        };
      }

      if (result.exitCode !== 0) {
        return {
          name: "aria2c",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: result.stderr.trim() || `exited with code ${result.exitCode}`,
        };
      }

      return {
        name: "aria2c",
        ok: true,
        configuredBinary: this.config.binary,
        resolvedPath,
        version: firstLine(result.stdout),
      };
    } catch (error) {
      return {
        name: "aria2c",
        ok: false,
        configuredBinary: this.config.binary,
        resolvedPath,
        error: error instanceof Error ? error.message : "version check failed",
      };
    }
  }

  private resolveBinary(): string {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      throw new Aria2cNotFoundError(this.config.binary);
    }

    return resolvedPath;
  }
}

function validateUrl(value: string): string {
  const url = value.trim();

  if (!url) {
    throw new TypeError("download URL is required");
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError("download URL must be a valid network URL");
  }

  if (
    !parsed.hostname ||
    !["http:", "https:", "ftp:", "sftp:"].includes(parsed.protocol)
  ) {
    throw new TypeError("download URL must use HTTP, HTTPS, FTP, or SFTP");
  }

  return url;
}

function validateFileName(fileName: string): string {
  const value = fileName.trim();

  if (!value || value === "." || value === ".." || basename(value) !== value) {
    throw new TypeError("file name must not contain a path");
  }

  return value;
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
