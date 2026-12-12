import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { writeOutputFile } from "@src/shared/files/write-output-file.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";
import type { InstaloaderConfig } from "../config.ts";
import { defaultInstaloaderConfig } from "../config.ts";
import {
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderOutputError,
  InstaloaderProcessError,
} from "../errors.ts";
import {
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import type {
  InstaloaderDiagnostic,
  InstaloaderDownloadRequest,
  InstaloaderDownloadResult,
  InstaloaderMetadataRequest,
  InstaloaderMetadataResult,
  MediaItemRange,
} from "../types.ts";
import {
  buildArgs,
  extractInstagramShortcode,
  type ResolvedAuth,
} from "./instaloader-args.ts";
import { collectMediaPaths, selectMetadataFile } from "./instaloader-files.ts";
import {
  parseMetadataJson,
  resolveMetadataFields,
  selectMetadata,
} from "./instaloader-metadata.ts";

type InstaloaderDependencies = {
  which: (binary: string) => string | null;
  runProcess: typeof runProcess;
  fileExists: (path: string) => Promise<boolean>;
  ensureDirectory: (path: string) => Promise<void>;
  listDirectory: (path: string) => Promise<string[]>;
  readTextFile: (path: string) => Promise<string>;
  writeTextFile: (path: string, contents: string) => Promise<void>;
  makeTemporaryDirectory: (prefix: string) => Promise<string>;
  removeDirectory: (path: string) => Promise<void>;
};

const doctorTimeoutMs = 5000;

export class InstaloaderProvider {
  readonly config: InstaloaderConfig;
  private readonly dependencies: InstaloaderDependencies;

  constructor(
    config: InstaloaderConfig = defaultInstaloaderConfig,
    dependencies: Partial<InstaloaderDependencies> = {},
  ) {
    this.config = { ...config };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
      fileExists:
        dependencies.fileExists ?? ((path) => Bun.file(path).exists()),
      ensureDirectory:
        dependencies.ensureDirectory ??
        (async (path) => {
          await mkdir(path, { recursive: true });
        }),
      listDirectory: dependencies.listDirectory ?? readdir,
      readTextFile:
        dependencies.readTextFile ??
        ((path) => readFile(path, { encoding: "utf8" })),
      writeTextFile: dependencies.writeTextFile ?? writeOutputFile,
      makeTemporaryDirectory:
        dependencies.makeTemporaryDirectory ?? ((prefix) => mkdtemp(prefix)),
      removeDirectory:
        dependencies.removeDirectory ??
        (async (path) => {
          await rm(path, { recursive: true, force: true });
        }),
    };
  }

  async download(
    request: InstaloaderDownloadRequest,
  ): Promise<InstaloaderDownloadResult> {
    const shortcode = extractInstagramShortcode(request.url);
    const requestedItemSelection = request.itemSelection
      ? normalizeMediaItemSelection(request.itemSelection)
      : undefined;
    const itemExclusion = request.itemExclusion
      ? normalizeMediaItemSelection(request.itemExclusion)
      : undefined;
    let itemSelection: MediaItemRange[] | undefined;
    if (request.metadataFields !== undefined && !request.writeMetadata) {
      throw new TypeError("metadata fields require metadata output");
    }

    const fields = request.writeMetadata
      ? resolveMetadataFields(request.metadataFields)
      : undefined;
    let durationMs = 0;

    if (requestedItemSelection || itemExclusion) {
      const metadataResult = await this.getMetadata({
        url: request.url,
        metadataFields: ["mediaCount"],
        username: request.username,
        sessionFile: request.sessionFile,
      });
      const itemCount = metadataResult.metadata.mediaCount;
      if (!itemCount) {
        throw new InstaloaderOutputError(
          "instaloader metadata did not include a media item count",
        );
      }
      itemSelection = resolveMediaItemSelection(
        itemCount,
        requestedItemSelection,
        itemExclusion,
      );
      durationMs += metadataResult.durationMs;
    }

    const binary = this.resolveBinary();
    const auth = await this.resolveAuth(request.username, request.sessionFile);
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);

    await this.dependencies.ensureDirectory(outputDir);

    for (const itemRange of itemSelection ?? [undefined]) {
      const args = buildArgs(shortcode, outputDir, auth, {
        downloadMedia: true,
        writeMetadata: request.writeMetadata === true,
        itemRange,
      });
      const processResult = await this.execute(binary, args, auth.sessionPath);
      durationMs += processResult.durationMs;
    }

    const names = await this.dependencies.listDirectory(outputDir);
    const outputPaths = collectMediaPaths(
      names,
      outputDir,
      shortcode,
      itemSelection,
    );

    if (outputPaths.length === 0) {
      throw new InstaloaderOutputError(
        "instaloader completed without producing a supported media file",
      );
    }

    const result: InstaloaderDownloadResult = {
      provider: "instaloader",
      outputDir,
      outputPaths,
      durationMs,
    };

    if (fields) {
      const rawMetadata = await this.readMetadata(names, outputDir, shortcode);
      result.metadata = selectMetadata(rawMetadata, fields);
      result.metadataFileWritten = true;
    }

    return result;
  }

  async getMetadata(
    request: InstaloaderMetadataRequest,
  ): Promise<InstaloaderMetadataResult> {
    const shortcode = extractInstagramShortcode(request.url);
    const fields = resolveMetadataFields(request.metadataFields);
    const binary = this.resolveBinary();
    const auth = await this.resolveAuth(request.username, request.sessionFile);
    const requestedOutputDir = normalizeOptionalString(
      request.outputDir,
      "metadata output directory",
    );
    const temporaryDir = await this.dependencies.makeTemporaryDirectory(
      join(tmpdir(), "blip-instaloader-"),
    );

    try {
      const args = buildArgs(shortcode, temporaryDir, auth, {
        downloadMedia: false,
        writeMetadata: true,
      });
      const processResult = await this.execute(binary, args, auth.sessionPath);
      const names = await this.dependencies.listDirectory(temporaryDir);
      const rawMetadata = await this.readMetadata(
        names,
        temporaryDir,
        shortcode,
      );

      const metadata = selectMetadata(rawMetadata, fields);
      const result: InstaloaderMetadataResult = {
        provider: "instaloader",
        metadata,
        durationMs: processResult.durationMs,
      };

      if (requestedOutputDir) {
        const outputDir = resolve(requestedOutputDir);
        await this.dependencies.ensureDirectory(outputDir);
        const outputPath = join(outputDir, `${shortcode}.json`);
        await this.dependencies.writeTextFile(
          outputPath,
          `${JSON.stringify(metadata, null, 2)}\n`,
        );
        result.outputPath = outputPath;
      }

      return result;
    } finally {
      await this.dependencies.removeDirectory(temporaryDir);
    }
  }

  async diagnose(): Promise<InstaloaderDiagnostic> {
    const warnings = await this.collectWarnings();
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      return {
        name: "instaloader",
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
          name: "instaloader",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: `version check timed out after ${doctorTimeoutMs}ms`,
          warnings,
        };
      }

      if (result.exitCode !== 0) {
        return {
          name: "instaloader",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: result.stderr.trim() || `exited with code ${result.exitCode}`,
          warnings,
        };
      }

      return {
        name: "instaloader",
        ok: true,
        configuredBinary: this.config.binary,
        resolvedPath,
        version: firstLine(result.stdout),
        warnings,
      };
    } catch (error) {
      return {
        name: "instaloader",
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
      throw new InstaloaderNotFoundError(this.config.binary);
    }

    return resolvedPath;
  }

  private async resolveAuth(
    requestUsername: string | undefined,
    requestSessionFile: string | undefined,
  ): Promise<ResolvedAuth> {
    if (
      (requestUsername !== undefined) !==
      (requestSessionFile !== undefined)
    ) {
      throw new TypeError(
        "Instaloader username and session file overrides must be supplied together",
      );
    }

    const useRequestAuth =
      requestUsername !== undefined && requestSessionFile !== undefined;
    const username = normalizeOptionalString(
      useRequestAuth ? requestUsername : this.config.username,
      "Instaloader username",
    );
    const sessionFile = normalizeOptionalString(
      useRequestAuth ? requestSessionFile : this.config.sessionFile,
      "Instaloader session file",
    );

    if (Boolean(username) !== Boolean(sessionFile)) {
      throw new TypeError(
        "Instaloader username and session file must be configured together",
      );
    }

    if (!username || !sessionFile) {
      return {};
    }

    const sessionPath = resolve(sessionFile);

    if (!(await this.dependencies.fileExists(sessionPath))) {
      throw new InstaloaderAuthenticationError(
        "configured Instaloader session file does not exist",
      );
    }

    return { username, sessionPath };
  }

  private async execute(
    binary: string,
    args: readonly string[],
    sessionPath: string | undefined,
  ): Promise<ProcessResult> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        timeoutMs: this.config.timeoutMs,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      throw new InstaloaderProcessError(
        `failed to start instaloader: ${redactSessionPath(message, sessionPath)}`,
      );
    }

    const stderr = redactSessionPath(result.stderr, sessionPath);

    if (result.timedOut) {
      throw new InstaloaderProcessError(
        `instaloader timed out after ${this.config.timeoutMs}ms`,
        result.exitCode,
        stderr,
      );
    }

    if (result.exitCode === 3) {
      throw new InstaloaderAuthenticationError(
        "instaloader could not load an authenticated session",
        result.exitCode,
        stderr,
      );
    }

    if (result.exitCode !== 0) {
      throw new InstaloaderProcessError(
        `instaloader failed with exit code ${result.exitCode}`,
        result.exitCode,
        stderr,
      );
    }

    return { ...result, stderr };
  }

  private async readMetadata(
    names: readonly string[],
    outputDir: string,
    shortcode: string,
  ): Promise<Record<string, unknown>> {
    const metadataName = selectMetadataFile(names, shortcode);

    if (!metadataName) {
      throw new InstaloaderOutputError(
        "instaloader completed without producing metadata JSON",
      );
    }

    const contents = await this.dependencies.readTextFile(
      join(outputDir, metadataName),
    );
    return parseMetadataJson(contents);
  }

  private async collectWarnings(): Promise<string[]> {
    const warnings: string[] = [];
    const hasUsername = Boolean(this.config.username?.trim());
    const hasSession = Boolean(this.config.sessionFile?.trim());

    if (hasUsername !== hasSession) {
      warnings.push(
        "Instaloader username and session file must be configured together",
      );
      return warnings;
    }

    if (hasSession && this.config.sessionFile) {
      try {
        if (
          !(await this.dependencies.fileExists(
            resolve(this.config.sessionFile),
          ))
        ) {
          warnings.push("configured Instaloader session file not found");
        }
      } catch {
        warnings.push(
          "configured Instaloader session file could not be checked",
        );
      }
    }

    return warnings;
  }
}

function normalizeOptionalString(
  value: string | undefined,
  name: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim();
  if (!normalized) {
    throw new TypeError(`${name} must not be empty`);
  }

  return normalized;
}

function redactSessionPath(
  value: string,
  sessionPath: string | undefined,
): string {
  return sessionPath ? value.split(sessionPath).join("<session-file>") : value;
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
