import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";
import type { InstaloaderConfig } from "../config.ts";
import { defaultInstaloaderConfig } from "../config.ts";
import {
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderOutputError,
  InstaloaderProcessError,
} from "../errors.ts";
import {
  mediaItemIsSelected,
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import {
  defaultInstaloaderMetadataFields,
  instaloaderMetadataFields,
  type InstaloaderDiagnostic,
  type InstaloaderDownloadRequest,
  type InstaloaderDownloadResult,
  type InstaloaderLocation,
  type InstaloaderMediaItem,
  type InstaloaderMetadata,
  type InstaloaderMetadataField,
  type InstaloaderMetadataRequest,
  type InstaloaderMetadataResult,
  type MediaItemRange,
} from "../types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type InstaloaderDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
  fileExists: (path: string) => Promise<boolean>;
  ensureDirectory: (path: string) => Promise<void>;
  listDirectory: (path: string) => Promise<string[]>;
  readTextFile: (path: string) => Promise<string>;
  writeTextFile: (path: string, contents: string) => Promise<void>;
  makeTemporaryDirectory: (prefix: string) => Promise<string>;
  removeDirectory: (path: string) => Promise<void>;
};

type ResolvedAuth = {
  username?: string;
  sessionPath?: string;
};

const doctorTimeoutMs = 5000;
const mediaExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".mp4"]);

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
      writeTextFile:
        dependencies.writeTextFile ??
        (async (path, contents) => {
          await writeFile(path, contents, { encoding: "utf8" });
        }),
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

function buildArgs(
  shortcode: string,
  outputDir: string,
  auth: ResolvedAuth,
  options: {
    downloadMedia: boolean;
    writeMetadata: boolean;
    itemRange?: MediaItemRange;
  },
): string[] {
  const args = [
    "--quiet",
    "--no-captions",
    "--no-video-thumbnails",
    "--no-profile-pic",
    "--sanitize-paths",
    "--dirname-pattern",
    outputDir,
    "--filename-pattern",
    shortcode,
  ];

  if (!options.downloadMedia) {
    args.push("--no-pictures", "--no-videos");
  }

  if (options.writeMetadata) {
    args.push("--no-compress-json");
  } else {
    args.push("--no-metadata-json");
  }

  if (options.itemRange) {
    const { start, end } = options.itemRange;
    args.push("--slide", start === end ? String(start) : `${start}-${end}`);
  }

  if (auth.username && auth.sessionPath) {
    args.push("--login", auth.username, "--sessionfile", auth.sessionPath);
  }

  args.push("--", `-${shortcode}`);
  return args;
}

function collectMediaPaths(
  names: readonly string[],
  outputDir: string,
  shortcode: string,
  itemSelection?: readonly MediaItemRange[],
): string[] {
  return names
    .map((name) => {
      const extension = extname(name).toLowerCase();
      if (!mediaExtensions.has(extension)) {
        return undefined;
      }

      const itemIndex = readMediaItemIndex(name, shortcode, extension);
      if (
        itemIndex === undefined ||
        (itemSelection && !mediaItemIsSelected(itemIndex, itemSelection))
      ) {
        return undefined;
      }

      return { itemIndex, name };
    })
    .filter(
      (item): item is { itemIndex: number; name: string } => item !== undefined,
    )
    .sort(
      (left, right) =>
        left.itemIndex - right.itemIndex || left.name.localeCompare(right.name),
    )
    .map(({ name }) => resolve(outputDir, name));
}

function readMediaItemIndex(
  name: string,
  shortcode: string,
  extension: string,
): number | undefined {
  const stem = name.slice(0, -extension.length);
  if (stem === shortcode) {
    return 1;
  }

  const prefix = `${shortcode}_`;
  if (!stem.startsWith(prefix)) {
    return undefined;
  }

  const index = Number(stem.slice(prefix.length));
  return Number.isSafeInteger(index) && index > 0 ? index : undefined;
}

function selectMetadataFile(
  names: readonly string[],
  shortcode: string,
): string | undefined {
  const candidates = names
    .filter(
      (name) =>
        name.startsWith(shortcode) && name.toLowerCase().endsWith(".json"),
    )
    .sort();

  return (
    candidates.find((name) => name === `${shortcode}.json`) ?? candidates[0]
  );
}

function parseMetadataJson(value: string): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new InstaloaderOutputError(
      "instaloader returned invalid metadata JSON",
    );
  }

  if (!isRecord(parsed)) {
    throw new InstaloaderOutputError(
      "instaloader returned unsupported metadata JSON",
    );
  }

  const node = parsed.node;
  return isRecord(node) ? node : parsed;
}

function resolveMetadataFields(
  requested: readonly InstaloaderMetadataField[] | undefined,
): InstaloaderMetadataField[] {
  const fields = requested
    ? [...new Set(requested)]
    : [...defaultInstaloaderMetadataFields];

  if (fields.length === 0) {
    throw new TypeError("at least one metadata field is required");
  }

  for (const field of fields) {
    if (!instaloaderMetadataFields.includes(field)) {
      throw new TypeError(`unsupported metadata field: ${field}`);
    }
  }

  return fields;
}

function selectMetadata(
  raw: Record<string, unknown>,
  fields: readonly InstaloaderMetadataField[],
): InstaloaderMetadata {
  const metadata: InstaloaderMetadata = {};
  const caption = readCaption(raw);
  const media = mapMedia(raw);

  for (const field of fields) {
    switch (field) {
      case "shortcode":
        assignString(metadata, "shortcode", raw.shortcode);
        break;
      case "mediaId":
        assignStringLike(metadata, "mediaId", raw.id);
        break;
      case "caption":
        assignString(metadata, "caption", caption);
        break;
      case "title":
        assignString(metadata, "title", raw.title);
        break;
      case "ownerUsername":
        assignString(
          metadata,
          "ownerUsername",
          readNested(raw, "owner", "username"),
        );
        break;
      case "ownerId":
        assignStringLike(metadata, "ownerId", readNested(raw, "owner", "id"));
        break;
      case "takenAt":
        assignNumber(metadata, "takenAt", raw.taken_at_timestamp);
        break;
      case "likeCount":
        assignNumber(
          metadata,
          "likeCount",
          readCount(raw.edge_media_preview_like) ??
            readCount(raw.edge_liked_by),
        );
        break;
      case "commentCount":
        assignNumber(
          metadata,
          "commentCount",
          readCount(raw.edge_media_to_parent_comment) ??
            readCount(raw.edge_media_to_comment),
        );
        break;
      case "type":
        assignString(metadata, "type", raw.__typename);
        break;
      case "isVideo":
        assignBoolean(metadata, "isVideo", raw.is_video);
        break;
      case "mediaCount":
        metadata.mediaCount = media.length;
        break;
      case "thumbnail":
        assignString(metadata, "thumbnail", raw.display_url);
        break;
      case "videoUrl":
        assignString(metadata, "videoUrl", raw.video_url);
        break;
      case "videoViewCount":
        assignNumber(
          metadata,
          "videoViewCount",
          raw.video_view_count ?? raw.video_play_count,
        );
        break;
      case "videoDuration":
        assignNumber(metadata, "videoDuration", raw.video_duration);
        break;
      case "hashtags":
        metadata.hashtags = extractMatches(caption, /#([\p{L}\p{N}_]+)/gu);
        break;
      case "mentions":
        metadata.mentions = extractMatches(caption, /@([A-Za-z0-9._]+)/g);
        break;
      case "taggedUsers":
        metadata.taggedUsers = readTaggedUsers(raw);
        break;
      case "location": {
        const location = mapLocation(raw.location);
        if (location) {
          metadata.location = location;
        }
        break;
      }
      case "media":
        metadata.media = media;
        break;
    }
  }

  return metadata;
}

function mapMedia(raw: Record<string, unknown>): InstaloaderMediaItem[] {
  const sidecar = raw.edge_sidecar_to_children;
  const edges =
    isRecord(sidecar) && Array.isArray(sidecar.edges)
      ? sidecar.edges
      : undefined;
  const nodes = edges
    ? edges
        .map((edge) =>
          isRecord(edge) && isRecord(edge.node) ? edge.node : undefined,
        )
        .filter((node): node is Record<string, unknown> => Boolean(node))
    : [raw];

  return nodes.map((node, index) => {
    const item: InstaloaderMediaItem = { index: index + 1 };
    assignString(item, "type", node.__typename);
    assignBoolean(item, "isVideo", node.is_video);
    assignString(item, "thumbnail", node.display_url);
    assignString(item, "videoUrl", node.video_url);
    return item;
  });
}

function mapLocation(value: unknown): InstaloaderLocation | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const location: InstaloaderLocation = {};
  assignStringLike(location, "id", value.id);
  assignString(location, "name", value.name);
  assignString(location, "slug", value.slug);
  return Object.keys(location).length > 0 ? location : undefined;
}

function readCaption(raw: Record<string, unknown>): string | undefined {
  if (typeof raw.caption === "string") {
    return raw.caption;
  }

  const container = raw.edge_media_to_caption;
  if (!isRecord(container) || !Array.isArray(container.edges)) {
    return undefined;
  }

  const first = container.edges[0];
  if (!isRecord(first) || !isRecord(first.node)) {
    return undefined;
  }

  return typeof first.node.text === "string" ? first.node.text : undefined;
}

function readTaggedUsers(raw: Record<string, unknown>): string[] {
  const container = raw.edge_media_to_tagged_user;
  if (!isRecord(container) || !Array.isArray(container.edges)) {
    return [];
  }

  return container.edges.flatMap((edge) => {
    if (!isRecord(edge) || !isRecord(edge.node) || !isRecord(edge.node.user)) {
      return [];
    }

    return typeof edge.node.user.username === "string"
      ? [edge.node.user.username]
      : [];
  });
}

function extractMatches(value: string | undefined, pattern: RegExp): string[] {
  if (!value) {
    return [];
  }

  const matches = [...value.matchAll(pattern)]
    .map((match) => match[1])
    .filter((match): match is string => Boolean(match));

  return [...new Set(matches)];
}

function readCount(value: unknown): number | undefined {
  return isRecord(value) && typeof value.count === "number"
    ? value.count
    : undefined;
}

function readNested(
  value: Record<string, unknown>,
  parent: string,
  child: string,
): unknown {
  const nested = value[parent];
  return isRecord(nested) ? nested[child] : undefined;
}

function extractInstagramShortcode(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("a valid Instagram post URL is required");
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segments = url.pathname.split("/").filter(Boolean);
  const type = segments[0]?.toLowerCase();
  const shortcode = segments[1];

  if (
    (host !== "instagram.com" && !host.endsWith(".instagram.com")) ||
    !["p", "reel", "tv"].includes(type ?? "") ||
    !shortcode ||
    !/^[A-Za-z0-9_-]+$/.test(shortcode)
  ) {
    throw new TypeError(
      "Instaloader supports single Instagram /p/, /reel/, and /tv/ URLs",
    );
  }

  return shortcode;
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

function assignString<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "string") {
    target[key] = value as T[K];
  }
}

function assignStringLike<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "string" || typeof value === "number") {
    target[key] = String(value) as T[K];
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
