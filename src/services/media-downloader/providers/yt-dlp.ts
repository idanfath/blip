import { mkdir } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";

import { writeOutputFile } from "@src/shared/files/write-output-file.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";
import type { YtDlpConfig } from "../config.ts";
import { defaultYtDlpConfig } from "../config.ts";
import { YtDlpNotFoundError, YtDlpProcessError } from "../errors.ts";
import {
  defaultYtDlpMetadataFields,
  ytDlpMetadataFields,
  type YtDlpComment,
  type YtDlpDiagnostic,
  type YtDlpDownloadRequest,
  type YtDlpDownloadResult,
  type YtDlpFormat,
  type YtDlpMetadata,
  type YtDlpMetadataField,
  type YtDlpMetadataRequest,
  type YtDlpMetadataResult,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type YtDlpDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
  fileExists: (path: string) => Promise<boolean>;
};

const doctorTimeoutMs = 5000;
const metadataPrefix = "__BLIP_METADATA__";
const outputPathPrefix = "__BLIP_PATH__";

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

    const args = [
      "--ignore-config",
      "--no-playlist",
      "--format-sort",
      `res:${maxResolution}`,
      "--paths",
      outputDir,
    ];

    if (cookiePath) {
      args.push("--cookies", cookiePath);
    }

    if (outputTemplate) {
      args.push("--output", outputTemplate);
    }

    if (request.writeMetadata) {
      args.push("--write-info-json", "--no-write-playlist-metafiles");
      addCommentArgs(args, request.includeComments === true, commentLimit);
      args.push("--print", `video:${metadataPrefix}%()j`);
    }

    args.push(
      "--print",
      `after_move:${outputPathPrefix}%(filepath)s`,
      "--no-simulate",
      "--",
      url,
    );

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
    const args = ["--ignore-config", "--no-playlist"];

    if (cookiePath) {
      args.push("--cookies", cookiePath);
    }

    addCommentArgs(args, request.includeComments === true, commentLimit);
    args.push("--dump-single-json", "--", url);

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

function addCommentArgs(
  args: string[],
  includeComments: boolean,
  commentLimit: number,
): void {
  if (!includeComments) {
    return;
  }

  args.push(
    "--write-comments",
    "--extractor-args",
    `youtube:max_comments=${commentLimit}`,
  );
}

function validateMetadataOptions(
  request: {
    metadataFields?: readonly YtDlpMetadataField[];
    includeComments?: boolean;
    commentLimit?: number;
  },
  metadataEnabled: boolean,
): void {
  const hasMetadataOptions =
    request.metadataFields !== undefined ||
    request.includeComments === true ||
    request.commentLimit !== undefined;

  if (hasMetadataOptions && !metadataEnabled) {
    throw new TypeError("metadata options require metadata output");
  }

  if (request.commentLimit !== undefined && !request.includeComments) {
    throw new TypeError("comment limit requires comments");
  }

  if (
    request.metadataFields?.includes("comments") &&
    !request.includeComments
  ) {
    throw new TypeError("the comments metadata field requires comments");
  }
}

function resolveMetadataFields(
  requested: readonly YtDlpMetadataField[] | undefined,
  includeComments: boolean,
): YtDlpMetadataField[] {
  const fields = requested
    ? [...new Set(requested)]
    : [...defaultYtDlpMetadataFields];

  if (fields.length === 0) {
    throw new TypeError("at least one metadata field is required");
  }

  for (const field of fields) {
    if (!ytDlpMetadataFields.includes(field)) {
      throw new TypeError(`unsupported metadata field: ${field}`);
    }
  }

  if (includeComments && !fields.includes("comments")) {
    fields.push("comments");
  }

  return fields;
}

function parseDownloadOutput(
  result: ProcessResult,
  expectMetadata: boolean,
): {
  outputPaths: string[];
  rawMetadata?: Record<string, unknown>;
} {
  const outputPaths: string[] = [];
  let rawMetadata: Record<string, unknown> | undefined;

  for (const line of result.stdout.split(/\r?\n/)) {
    if (line.startsWith(outputPathPrefix)) {
      outputPaths.push(resolve(line.slice(outputPathPrefix.length)));
      continue;
    }

    if (line.startsWith(metadataPrefix)) {
      rawMetadata = parseMetadataJson(
        line.slice(metadataPrefix.length),
        result,
      );
    }
  }

  if (outputPaths.length === 0) {
    throw new YtDlpProcessError(
      "yt-dlp completed without reporting an output path",
      result.exitCode,
      result.stderr,
    );
  }

  if (expectMetadata && !rawMetadata) {
    throw new YtDlpProcessError(
      "yt-dlp completed without reporting metadata",
      result.exitCode,
      result.stderr,
    );
  }

  return { outputPaths, rawMetadata };
}

function parseMetadataJson(
  value: string,
  result: ProcessResult,
): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new YtDlpProcessError(
      "yt-dlp returned invalid metadata JSON",
      result.exitCode,
      result.stderr,
    );
  }

  if (!isRecord(parsed) || parsed._type === "playlist") {
    throw new YtDlpProcessError(
      "yt-dlp returned unsupported metadata JSON",
      result.exitCode,
      result.stderr,
    );
  }

  return parsed;
}

function selectMetadata(
  raw: Record<string, unknown>,
  fields: readonly YtDlpMetadataField[],
  commentLimit: number,
): YtDlpMetadata {
  const metadata: YtDlpMetadata = {};

  for (const field of fields) {
    switch (field) {
      case "id":
        assignString(metadata, "id", raw.id);
        break;
      case "title":
        assignString(metadata, "title", raw.title);
        break;
      case "description":
        assignString(metadata, "description", raw.description);
        break;
      case "uploader":
        assignString(metadata, "uploader", raw.uploader);
        break;
      case "channel":
        assignString(metadata, "channel", raw.channel);
        break;
      case "durationSeconds":
        assignNumber(metadata, "durationSeconds", raw.duration);
        break;
      case "viewCount":
        assignNumber(metadata, "viewCount", raw.view_count);
        break;
      case "likeCount":
        assignNumber(metadata, "likeCount", raw.like_count);
        break;
      case "commentCount":
        assignNumber(metadata, "commentCount", raw.comment_count);
        break;
      case "thumbnail":
        assignString(metadata, "thumbnail", raw.thumbnail);
        break;
      case "webpageUrl":
        assignString(metadata, "webpageUrl", raw.webpage_url);
        break;
      case "uploadDate":
        assignString(metadata, "uploadDate", raw.upload_date);
        break;
      case "timestamp":
        assignNumber(metadata, "timestamp", raw.timestamp);
        break;
      case "availability":
        assignString(metadata, "availability", raw.availability);
        break;
      case "isLive":
        assignBoolean(metadata, "isLive", raw.is_live);
        break;
      case "tags":
        assignStringArray(metadata, "tags", raw.tags);
        break;
      case "categories":
        assignStringArray(metadata, "categories", raw.categories);
        break;
      case "formats":
        metadata.formats = mapFormats(raw.formats);
        break;
      case "comments":
        metadata.comments = mapComments(raw.comments, commentLimit);
        break;
    }
  }

  return metadata;
}

function mapFormats(value: unknown): YtDlpFormat[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isRecord).map((raw) => {
    const format: YtDlpFormat = {};
    assignString(format, "id", raw.format_id);
    assignString(format, "extension", raw.ext);
    assignString(format, "resolution", raw.resolution);
    assignNumber(format, "width", raw.width);
    assignNumber(format, "height", raw.height);
    assignNumber(format, "fps", raw.fps);
    assignString(format, "videoCodec", raw.vcodec);
    assignString(format, "audioCodec", raw.acodec);
    assignString(format, "protocol", raw.protocol);
    assignNumber(format, "fileSize", raw.filesize ?? raw.filesize_approx);
    return format;
  });
}

function mapComments(value: unknown, limit: number): YtDlpComment[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .slice(0, limit)
    .map((raw) => {
      const comment: YtDlpComment = {};
      assignString(comment, "id", raw.id);
      assignString(comment, "text", raw.text);
      assignString(comment, "author", raw.author);
      assignString(comment, "authorId", raw.author_id);
      assignNumber(comment, "timestamp", raw.timestamp);
      assignNumber(comment, "likeCount", raw.like_count);
      assignString(comment, "parent", raw.parent);
      return comment;
    });
}

function assignString<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "string") {
    target[key] = value as T[K];
  }
}

function assignNumber<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    target[key] = value as T[K];
  }
}

function assignBoolean<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "boolean") {
    target[key] = value as T[K];
  }
}

function assignStringArray<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (Array.isArray(value)) {
    target[key] = value.filter(
      (item): item is string => typeof item === "string",
    ) as T[K];
  }
}

function validateUrl(value: string): string {
  const url = value.trim();

  if (!url) {
    throw new TypeError("media URL is required");
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError("media URL must be a valid HTTP or HTTPS URL");
  }

  if (!parsed.hostname || !["http:", "https:"].includes(parsed.protocol)) {
    throw new TypeError("media URL must use HTTP or HTTPS");
  }

  if (isKnownYouTubeCollectionUrl(url)) {
    throw new TypeError("YouTube playlist and channel URLs are not supported");
  }

  return url;
}

function isKnownYouTubeCollectionUrl(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (
    host !== "youtube.com" &&
    host !== "youtube-nocookie.com" &&
    !host.endsWith(".youtube.com")
  ) {
    return false;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  const firstSegment = segments[0]?.toLowerCase();

  if (
    host === "youtube-nocookie.com" &&
    firstSegment === "embed" &&
    segments[1]
  ) {
    return false;
  }

  if (
    url.searchParams.get("v") ||
    (["embed", "live", "shorts", "clip"].includes(firstSegment ?? "") &&
      segments[1])
  ) {
    return false;
  }

  if (url.searchParams.get("list")) {
    return true;
  }

  return (
    firstSegment === undefined ||
    firstSegment.startsWith("@") ||
    [
      "browse",
      "c",
      "channel",
      "feed",
      "hashtag",
      "playlist",
      "results",
      "user",
    ].includes(firstSegment)
  );
}

function validatePositiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive integer`);
  }

  return value;
}

function validateOutputDir(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("metadata output directory must not be empty");
  }

  return resolve(normalized);
}

function metadataFileStem(value: unknown, fallback: string): string {
  const raw =
    typeof value === "string" || typeof value === "number"
      ? String(value).trim()
      : "";
  const normalized = raw
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+|\.+$/g, "");

  return normalized || fallback;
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
    throw new TypeError(
      "output template must be a file name template without a path",
    );
  }

  return value;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
