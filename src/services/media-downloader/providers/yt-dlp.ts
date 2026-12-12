import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

import { writeOutputFile } from "@src/shared/files/write-output-file.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";
import type { YtDlpConfig } from "../config.ts";
import { defaultYtDlpConfig } from "../config.ts";
import { YtDlpNotFoundError, YtDlpProcessError } from "../errors.ts";
import type {
  YtDlpDiagnostic,
  YtDlpDownloadRequest,
  YtDlpDownloadResult,
  YtDlpMetadataRequest,
  YtDlpMetadataResult,
} from "../types.ts";
import { buildDownloadArgs, buildMetadataArgs } from "./yt-dlp-args.ts";
import {
  metadataFileStem,
  resolveMetadataFields,
  selectMetadata,
} from "./yt-dlp-metadata.ts";
import { parseDownloadOutput, parseMetadataJson } from "./yt-dlp-output.ts";
import {
  validateMetadataOptions,
  validateOutputDir,
  validateOutputTemplate,
  validatePositiveInteger,
  validateUrl,
} from "./yt-dlp-validation.ts";

type YtDlpDependencies = {
  which: (binary: string) => string | null;
  runProcess: typeof runProcess;
  fileExists: (path: string) => Promise<boolean>;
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
      fileExists:
        dependencies.fileExists ?? ((path) => Bun.file(path).exists()),
    };
  }

  async download(request: YtDlpDownloadRequest): Promise<YtDlpDownloadResult> {
    const url = validateUrl(request.url);
    const outputTemplate = request.outputTemplate
      ? validateOutputTemplate(request.outputTemplate)
      : undefined;
    const maxResolution = validatePositiveInteger(
      request.maxResolution ?? this.config.maxResolution,
      "max resolution",
    );
    validateMetadataOptions(request, request.writeMetadata === true);

    const binary = this.resolveBinary();
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);
    const cookiePath = await this.resolveCookiePath(request.cookiesFile);
    const fields = request.writeMetadata
      ? resolveMetadataFields(
          request.metadataFields,
          request.includeComments === true,
        )
      : undefined;
    const commentLimit = request.includeComments
      ? validatePositiveInteger(
          request.commentLimit ?? this.config.commentLimit,
          "comment limit",
        )
      : this.config.commentLimit;

    await mkdir(outputDir, { recursive: true });

    const args = buildDownloadArgs({
      url,
      cookiePath,
      includeComments: request.includeComments === true,
      commentLimit,
      outputTemplate,
      outputDir,
      maxResolution,
      writeMetadata: request.writeMetadata,
    });

    const processResult = await this.execute(binary, args, cookiePath);
    const parsed = parseDownloadOutput(
      processResult,
      request.writeMetadata === true,
    );
    const result: YtDlpDownloadResult = {
      provider: "yt-dlp",
      outputDir,
      outputPaths: parsed.outputPaths,
      durationMs: processResult.durationMs,
    };

    if (parsed.rawMetadata && fields) {
      result.metadata = selectMetadata(
        parsed.rawMetadata,
        fields,
        commentLimit,
      );
      result.metadataFileWritten = true;
    }

    return result;
  }

  async getMetadata(
    request: YtDlpMetadataRequest,
  ): Promise<YtDlpMetadataResult> {
    const url = validateUrl(request.url);
    validateMetadataOptions(request, true);

    const binary = this.resolveBinary();
    const cookiePath = await this.resolveCookiePath(request.cookiesFile);
    const fields = resolveMetadataFields(
      request.metadataFields,
      request.includeComments === true,
    );
    const commentLimit = request.includeComments
      ? validatePositiveInteger(
          request.commentLimit ?? this.config.commentLimit,
          "comment limit",
        )
      : this.config.commentLimit;
    const args = buildMetadataArgs({
      url,
      cookiePath,
      includeComments: request.includeComments === true,
      commentLimit,
    });

    const processResult = await this.execute(binary, args, cookiePath);
    const rawMetadata = parseMetadataJson(
      processResult.stdout.trim(),
      processResult,
    );

    const metadata = selectMetadata(rawMetadata, fields, commentLimit);
    const result: YtDlpMetadataResult = {
      provider: "yt-dlp",
      metadata,
      durationMs: processResult.durationMs,
    };

    if (request.outputDir !== undefined) {
      const outputDir = validateOutputDir(request.outputDir);
      const outputPath = join(
        outputDir,
        `${metadataFileStem(rawMetadata.id, "yt-dlp-metadata")}.json`,
      );
      await writeOutputFile(
        outputPath,
        `${JSON.stringify(metadata, null, 2)}\n`,
      );
      result.outputPath = outputPath;
    }

    return result;
  }

  async diagnose(): Promise<YtDlpDiagnostic> {
    const warnings = await this.collectWarnings();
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

  private async resolveCookiePath(
    requestCookiesFile: string | undefined,
  ): Promise<string | undefined> {
    const configured = requestCookiesFile ?? this.config.cookiesFile;

    if (configured === undefined) {
      return undefined;
    }

    const value = configured.trim();

    if (!value) {
      throw new TypeError("cookies file must not be empty");
    }

    const cookiePath = resolve(value);

    if (!(await this.dependencies.fileExists(cookiePath))) {
      throw new YtDlpProcessError("yt-dlp cookies file does not exist");
    }

    return cookiePath;
  }

  private async execute(
    binary: string,
    args: readonly string[],
    cookiePath: string | undefined,
  ): Promise<ProcessResult> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      throw new YtDlpProcessError(
        `failed to start yt-dlp: ${redactCookiePath(message, cookiePath)}`,
      );
    }

    const stderr = redactCookiePath(result.stderr, cookiePath);

    if (result.timedOut) {
      throw new YtDlpProcessError(
        `yt-dlp timed out after ${this.config.timeoutMs}ms`,
        result.exitCode,
        stderr,
      );
    }

    if (result.exitCode !== 0) {
      throw new YtDlpProcessError(
        `yt-dlp failed with exit code ${result.exitCode}`,
        result.exitCode,
        stderr,
      );
    }

    return { ...result, stderr };
  }

  private async collectWarnings(): Promise<string[]> {
    const warnings: string[] = [];

    if (!this.dependencies.which("ffmpeg")) {
      warnings.push(
        "ffmpeg not found; format merging and post-processing may be limited",
      );
    }

    if (!this.dependencies.which("ffprobe")) {
      warnings.push("ffprobe not found; media inspection may be limited");
    }

    if (this.config.cookiesFile) {
      try {
        const cookiePath = resolve(this.config.cookiesFile);

        if (!(await this.dependencies.fileExists(cookiePath))) {
          warnings.push("configured yt-dlp cookies file not found");
        }
      } catch {
        warnings.push("configured yt-dlp cookies file could not be checked");
      }
    }

    return warnings;
  }
}

function redactCookiePath(
  value: string,
  cookiePath: string | undefined,
): string {
  if (!cookiePath) {
    return value;
  }

  return value.split(cookiePath).join("<cookies-file>");
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
