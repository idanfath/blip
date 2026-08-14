import { mkdir, open, rm } from "node:fs/promises";
import { isIP } from "node:net";
import { basename, extname, join, resolve } from "node:path";

import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import { defaultTikwmConfig, type TikwmConfig } from "../config.ts";
import {
  mediaItemIsSelected,
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import type {
  MediaItemRange,
  TikwmAuthor,
  TikwmDownloadRequest,
  TikwmDownloadResult,
  TikwmEngagement,
  TikwmImage,
  TikwmMetadata,
  TikwmMetadataRequest,
  TikwmMetadataResult,
  TikwmMusic,
  TikwmVideo,
  TikwmVideoQuality,
} from "../types.ts";

type ResolvedTikwmMetadata = {
  metadata: TikwmMetadata;
};

type TikwmDownloadItem = {
  type: "video" | "image" | "music";
  url: string;
  index?: number;
  quality?: TikwmVideoQuality;
};

const extensionByContentType = {
  "audio/mp4": ".m4a",
  "audio/mpeg": ".mp3",
  "image/heic": ".heic",
  "image/heif": ".heic",
  "image/jpg": ".jpg",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
} as const;

const maxMediaBytes = 1024 * 1024 * 1024;

export class TikwmProvider {
  readonly config: TikwmConfig;

  constructor(
    config: TikwmConfig = defaultTikwmConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {
    this.config = {
      ...config,
      baseUrl: normalizeBaseUrl(config.baseUrl),
    };
  }

  async download(request: TikwmDownloadRequest): Promise<TikwmDownloadResult> {
    const startedAt = performance.now();
    validateMusicOptions(request);
    const requestedItemSelection = request.itemSelection
      ? normalizeMediaItemSelection(request.itemSelection)
      : undefined;
    const itemExclusion = request.itemExclusion
      ? normalizeMediaItemSelection(request.itemExclusion)
      : undefined;
    const resolvedMetadata = await this.resolveMetadata(request.url);
    const metadata = resolvedMetadata.metadata;
    if (
      metadata.mediaType === "carousel" &&
      request.videoQuality !== undefined
    ) {
      throw new TypeError(
        "TikWM quality selection is supported only for videos",
      );
    }
    const outputDir = resolveOutputDir(
      request.outputDir ?? this.config.downloadDir,
    );
    const primaryMedia = request.musicOnly
      ? []
      : selectPrimaryMedia(
          metadata,
          request.videoQuality ?? "hd",
          requestedItemSelection,
          itemExclusion,
        );
    const music =
      request.downloadMusic || request.musicOnly
        ? selectMusic(metadata)
        : undefined;
    const outputPaths: string[] = [];

    for (const item of music ? [...primaryMedia, music] : primaryMedia) {
      outputPaths.push(
        await this.downloadMedia(item, metadata.postId, outputDir),
      );
    }

    const result: TikwmDownloadResult = {
      provider: "tikwm",
      outputDir,
      outputPaths,
      durationMs: elapsedMs(startedAt),
    };

    if (request.writeMetadata) {
      await writeUniqueFile(
        outputDir,
        `tiktok-${sanitizeStem(metadata.postId, "metadata")}.json`,
        `${JSON.stringify(metadata, null, 2)}\n`,
      );
      result.metadata = metadata;
      result.metadataFileWritten = true;
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  async getMetadata(
    request: TikwmMetadataRequest,
  ): Promise<TikwmMetadataResult> {
    const startedAt = performance.now();
    const { metadata } = await this.resolveMetadata(request.url);
    const result: TikwmMetadataResult = {
      provider: "tikwm",
      metadata,
      durationMs: elapsedMs(startedAt),
    };

    if (request.outputDir !== undefined) {
      const outputDir = resolveOutputDir(request.outputDir);
      result.outputPath = await writeUniqueFile(
        outputDir,
        `tiktok-${sanitizeStem(metadata.postId, "metadata")}.json`,
        `${JSON.stringify(metadata, null, 2)}\n`,
      );
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  private async resolveMetadata(url: string): Promise<ResolvedTikwmMetadata> {
    const sourceUrl = normalizeTikTokPostUrl(url);
    const requestUrl = new URL("api/", `${this.config.baseUrl}/`);
    requestUrl.searchParams.set("url", sourceUrl);
    requestUrl.searchParams.set("hd", "1");

    let response: Response;

    try {
      response = await fetchWithTimeout(
        requestUrl,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "blip",
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("TikWM metadata request timed out");
      }

      throw new Error("TikWM metadata request failed");
    }

    if (response.status === 429) {
      await response.body?.cancel().catch(() => {});
      throw new Error("TikWM metadata request was rate limited");
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `TikWM metadata request failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new Error("TikWM metadata request timed out");
      }
      throw new Error("TikWM returned invalid metadata JSON");
    }

    const root = requireRecord(payload, "TikWM returned invalid metadata");
    const code = readFiniteNumber(root.code);

    if (code !== 0) {
      const message = readSafeMessage(root.msg);
      throw new Error(
        message
          ? `TikWM returned an unsuccessful response: ${message}`
          : "TikWM returned an unsuccessful response",
      );
    }

    return {
      metadata: parseMetadata(
        requireRecord(root.data, "TikWM returned invalid metadata"),
      ),
    };
  }

  private async downloadMedia(
    media: TikwmDownloadItem,
    postId: string,
    outputDir: string,
  ): Promise<string> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        media.url,
        { headers: { "User-Agent": "blip" }, redirect: "error" },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`TikWM ${media.type} download timed out`);
      }

      throw new Error(`TikWM ${media.type} download failed`);
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `TikWM ${media.type} download failed with status ${response.status}`,
      );
    }

    let extension: string;
    try {
      extension = extensionForDownload(
        media,
        response.headers.get("content-type"),
      );
    } catch (error) {
      await response.body?.cancel().catch(() => {});
      throw error;
    }

    try {
      return await writeUniqueMediaFile(
        outputDir,
        fileNameForDownload(media, postId, extension),
        response,
        media.type,
        extension,
      );
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new Error(`TikWM ${media.type} download timed out`);
      }
      throw error;
    }
  }
}

export function isTikTokPostUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return false;
    }

    const host = normalizeHost(url.hostname);
    const segments = url.pathname.split("/").filter(Boolean);

    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
      return segments.length > 0;
    }

    if (host !== "tiktok.com" && !host.endsWith(".tiktok.com")) {
      return false;
    }

    if (segments[0]?.toLowerCase() === "t") {
      return Boolean(segments[1]);
    }

    return (
      Boolean(segments[0]?.startsWith("@")) &&
      /^@[A-Za-z0-9._-]+$/.test(segments[0] ?? "") &&
      ["video", "photo", "story"].includes(segments[1]?.toLowerCase() ?? "") &&
      /^\d+$/.test(segments[2] ?? "")
    );
  } catch {
    return false;
  }
}

function normalizeTikTokPostUrl(value: string): string {
  const normalized = value.trim();
  if (!isTikTokPostUrl(normalized)) {
    throw new TypeError(
      "TikWM supports public TikTok video, photo, story, and short-link URLs",
    );
  }
  return new URL(normalized).toString();
}

function parseMetadata(raw: Record<string, unknown>): TikwmMetadata {
  const postId = readIdentifier(raw.id);
  if (!postId) {
    throw new Error("TikWM returned invalid metadata");
  }

  const hasImageMedia = Array.isArray(raw.images) && raw.images.length > 0;
  const images = readImageItems(raw.images);
  if (hasImageMedia && images.length === 0) {
    throw new Error("TikWM response did not include downloadable images");
  }
  const video = hasImageMedia ? undefined : readVideo(raw);

  if (!hasImageMedia && !video) {
    throw new Error("TikWM response did not include downloadable video");
  }

  const base = {
    platform: "tiktok" as const,
    postId,
    isStory: raw.is_story === true,
  };
  const metadata: TikwmMetadata = video
    ? { ...base, mediaType: "video", images: [], video }
    : { ...base, mediaType: "carousel", images };

  assignString(metadata, "caption", raw.title);
  assignString(metadata, "region", raw.region);
  assignNumber(metadata, "durationSeconds", raw.duration);
  assignNumber(metadata, "createdAt", raw.create_time);
  assignUrl(metadata, "cover", raw.cover);
  assignUrl(metadata, "dynamicCover", raw.ai_dynamic_cover);
  assignUrl(metadata, "originalCover", raw.origin_cover);

  const contentDescription = readStringArray(raw.content_desc);
  if (contentDescription.length > 0) {
    metadata.contentDescription = contentDescription;
  }
  const author = readAuthor(raw.author);
  if (author) metadata.author = author;
  const music = readMusic(raw.music, raw.music_info);
  if (music) metadata.music = music;
  const engagement = readEngagement(raw);
  if (engagement) metadata.engagement = engagement;

  return metadata;
}

function readVideo(raw: Record<string, unknown>): TikwmVideo | undefined {
  const video: TikwmVideo = {};
  assignUrl(video, "standardUrl", raw.play);
  assignUrl(video, "watermarkedUrl", raw.wmplay);
  assignUrl(video, "hdUrl", raw.hdplay);
  assignNumber(video, "standardSize", raw.size);
  assignNumber(video, "watermarkedSize", raw.wm_size);
  assignNumber(video, "hdSize", raw.hd_size);
  return video.standardUrl || video.watermarkedUrl || video.hdUrl
    ? video
    : undefined;
}

function readImageItems(value: unknown): TikwmImage[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .flatMap((item) => {
      const url = readRemoteUrl(item);
      return url ? [url] : [];
    })
    .map((url, index) => ({ index: index + 1, url }));
}

function readAuthor(value: unknown): TikwmAuthor | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const author: TikwmAuthor = {};
  assignIdentifier(author, "id", value.id);
  assignString(author, "username", value.unique_id);
  assignString(author, "nickname", value.nickname);
  assignUrl(author, "avatar", value.avatar);
  return Object.keys(author).length > 0 ? author : undefined;
}

function readMusic(
  urlValue: unknown,
  infoValue: unknown,
): TikwmMusic | undefined {
  const info = isRecord(infoValue) ? infoValue : {};
  const url = readRemoteUrl(urlValue) ?? readRemoteUrl(info.play);
  if (!url) {
    return undefined;
  }

  const music: TikwmMusic = { url };
  assignIdentifier(music, "id", info.id);
  assignString(music, "title", info.title);
  assignString(music, "author", info.author);
  assignString(music, "album", info.album);
  assignNumber(music, "durationSeconds", info.duration);
  assignUrl(music, "cover", info.cover);
  if (typeof info.original === "boolean") music.original = info.original;
  return music;
}

function readEngagement(
  raw: Record<string, unknown>,
): TikwmEngagement | undefined {
  const engagement: TikwmEngagement = {};
  assignNumber(engagement, "views", raw.play_count);
  assignNumber(engagement, "likes", raw.digg_count);
  assignNumber(engagement, "comments", raw.comment_count);
  assignNumber(engagement, "shares", raw.share_count);
  assignNumber(engagement, "downloads", raw.download_count);
  assignNumber(engagement, "collects", raw.collect_count);
  return Object.keys(engagement).length > 0 ? engagement : undefined;
}

function selectPrimaryMedia(
  metadata: TikwmMetadata,
  quality: TikwmVideoQuality,
  requestedSelection: readonly MediaItemRange[] | undefined,
  exclusion: readonly MediaItemRange[] | undefined,
): TikwmDownloadItem[] {
  const hasItemFilter =
    requestedSelection !== undefined || exclusion !== undefined;

  if (metadata.mediaType === "video") {
    if (hasItemFilter) {
      throw new TypeError(
        "TikWM item selection is supported only for photo posts",
      );
    }

    return [selectVideo(metadata, quality)];
  }

  const selection = hasItemFilter
    ? resolveMediaItemSelection(
        metadata.images.length,
        requestedSelection,
        exclusion,
      )
    : undefined;

  return metadata.images
    .filter(
      (image) => !selection || mediaItemIsSelected(image.index, selection),
    )
    .map((image) => ({ type: "image", url: image.url, index: image.index }));
}

function selectVideo(
  metadata: TikwmMetadata,
  quality: TikwmVideoQuality,
): TikwmDownloadItem {
  const video = metadata.video;
  if (!video) {
    throw new Error("TikWM response did not include downloadable video");
  }

  if (quality === "watermarked") {
    if (!video.watermarkedUrl) {
      throw new Error("TikWM response did not include watermarked video");
    }
    return { type: "video", url: video.watermarkedUrl, quality };
  }

  const url =
    quality === "hd" ? (video.hdUrl ?? video.standardUrl) : video.standardUrl;
  if (!url) {
    throw new Error(`TikWM response did not include ${quality} video`);
  }
  return { type: "video", url, quality };
}

function selectMusic(metadata: TikwmMetadata): TikwmDownloadItem {
  if (!metadata.music) {
    throw new Error("TikWM response did not include source music");
  }
  return { type: "music", url: metadata.music.url };
}

function validateMusicOptions(request: TikwmDownloadRequest): void {
  if (request.downloadMusic && request.musicOnly) {
    throw new TypeError(
      "TikWM music and music-only options cannot be combined",
    );
  }
  if (
    request.musicOnly &&
    (request.itemSelection !== undefined || request.itemExclusion !== undefined)
  ) {
    throw new TypeError("TikWM item selection cannot be used with music-only");
  }
  if (request.musicOnly && request.videoQuality !== undefined) {
    throw new TypeError("TikWM quality cannot be used with music-only");
  }
}

function extensionForDownload(
  media: TikwmDownloadItem,
  contentTypeHeader: string | null,
): string {
  const contentType = contentTypeHeader?.split(";", 1)[0]?.trim().toLowerCase();
  const known = contentType
    ? extensionByContentType[contentType as keyof typeof extensionByContentType]
    : undefined;

  if (known && extensionMatchesMedia(media.type, contentType!)) {
    return known;
  }

  if (!contentType || contentType === "application/octet-stream") {
    return (
      extensionFromUrl(media.url, media.type) ?? fallbackExtension(media.type)
    );
  }

  throw new Error(
    `TikWM ${media.type} download returned unsupported content type: ${contentType}`,
  );
}

function extensionMatchesMedia(
  type: TikwmDownloadItem["type"],
  contentType: string,
): boolean {
  if (type === "video") return contentType.startsWith("video/");
  if (type === "image") return contentType.startsWith("image/");
  return contentType.startsWith("audio/");
}

function fallbackExtension(type: TikwmDownloadItem["type"]): string {
  if (type === "video") return ".mp4";
  if (type === "image") return ".jpg";
  return ".m4a";
}

function fileNameForDownload(
  media: TikwmDownloadItem,
  postId: string,
  extension: string,
): string {
  const stem = `tiktok-${sanitizeStem(postId, "media")}`;
  if (media.type === "image") return `${stem}-${media.index}${extension}`;
  if (media.type === "music") return `${stem}-music${extension}`;
  if (media.quality === "watermarked") return `${stem}-watermarked${extension}`;
  if (media.quality === "standard") return `${stem}-standard${extension}`;
  return `${stem}${extension}`;
}

function extensionFromUrl(
  value: string,
  type: TikwmDownloadItem["type"],
): string | undefined {
  try {
    const extension = extname(new URL(value).pathname).toLowerCase();
    const allowed =
      type === "video"
        ? [".mp4"]
        : type === "image"
          ? [".heic", ".heif", ".jpeg", ".jpg", ".png", ".webp"]
          : [".m4a", ".mp3"];
    return allowed.includes(extension) ? extension : undefined;
  } catch {
    return undefined;
  }
}

async function writeUniqueFile(
  outputDir: string,
  fileName: string,
  contents: string | Uint8Array,
): Promise<string> {
  const safeName = basename(fileName);
  const extension = extname(safeName);
  const stem = safeName.slice(0, safeName.length - extension.length);

  for (let index = 1; ; index += 1) {
    const candidate = index === 1 ? safeName : `${stem}-${index}${extension}`;
    const outputPath = join(outputDir, candidate);
    try {
      await writeOutputFile(outputPath, contents);
      return outputPath;
    } catch (error) {
      if (!isFileExistsError(error)) throw error;
    }
  }
}

async function writeUniqueMediaFile(
  outputDir: string,
  fileName: string,
  response: Response,
  type: TikwmDownloadItem["type"],
  extension: string,
): Promise<string> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxMediaBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`TikWM ${type} download exceeds the 1 GiB limit`);
  }

  const body = response.body;
  if (!body) {
    throw new Error(`TikWM ${type} download returned an empty file`);
  }

  const safeName = basename(fileName);
  const fileExtension = extname(safeName);
  const stem = safeName.slice(0, safeName.length - fileExtension.length);
  await mkdir(outputDir, { recursive: true });

  for (let index = 1; ; index += 1) {
    const candidate =
      index === 1 ? safeName : `${stem}-${index}${fileExtension}`;
    const outputPath = join(outputDir, candidate);
    let handle;

    try {
      handle = await open(outputPath, "wx");
    } catch (error) {
      if (isFileExistsError(error)) continue;
      throw error;
    }

    try {
      const reader = body.getReader();
      const prefix: number[] = [];
      let total = 0;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxMediaBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`TikWM ${type} download exceeds the 1 GiB limit`);
        }
        for (const byte of value) {
          if (prefix.length === 16) break;
          prefix.push(byte);
        }
        await writeAll(handle, value);
      }

      if (total === 0) {
        throw new Error(`TikWM ${type} download returned an empty file`);
      }
      if (!hasExpectedSignature(type, extension, new Uint8Array(prefix))) {
        throw new Error(`TikWM ${type} download returned invalid media`);
      }

      await handle.sync();
      await handle.close();
      return outputPath;
    } catch (error) {
      await handle.close().catch(() => {});
      await rm(outputPath, { force: true });
      throw error;
    }
  }
}

async function writeAll(
  handle: Awaited<ReturnType<typeof open>>,
  value: Uint8Array,
): Promise<void> {
  let offset = 0;
  while (offset < value.byteLength) {
    const { bytesWritten } = await handle.write(
      value,
      offset,
      value.byteLength - offset,
    );
    if (bytesWritten === 0) {
      throw new Error("TikWM media download could not write output");
    }
    offset += bytesWritten;
  }
}

function hasExpectedSignature(
  type: TikwmDownloadItem["type"],
  extension: string,
  bytes: Uint8Array,
): boolean {
  if (type === "video" || extension === ".m4a") {
    return asciiAt(bytes, 4, "ftyp");
  }
  if (extension === ".mp3") {
    return (
      asciiAt(bytes, 0, "ID3") ||
      (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
    );
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (extension === ".png") {
    return (
      bytes[0] === 0x89 &&
      asciiAt(bytes, 1, "PNG") &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (extension === ".webp") {
    return asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
  }
  if (extension === ".heic" || extension === ".heif") {
    return asciiAt(bytes, 4, "ftyp");
  }
  return false;
}

function asciiAt(bytes: Uint8Array, offset: number, expected: string): boolean {
  return [...expected].every(
    (character, index) => bytes[offset + index] === character.charCodeAt(0),
  );
}

function readRemoteUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/\.+$/, "");
    return url.protocol === "https:" &&
      hostname &&
      !url.username &&
      !url.password &&
      !isLocalHost(hostname)
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function isLocalHost(value: string): boolean {
  const host = value
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::" ||
    host === "::1"
  ) {
    return true;
  }

  if (isIP(host) === 6) {
    const first = Number.parseInt(host.split(":", 1)[0] ?? "", 16);
    return (
      host.startsWith("::ffff:") ||
      (Number.isInteger(first) &&
        ((first >= 0xfc00 && first <= 0xfdff) ||
          (first >= 0xfe80 && first <= 0xfebf)))
    );
  }

  const octets = host.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) {
    return false;
  }
  const [first, second] = octets as [number, number, number, number];
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function requireRecord(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(message);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readIdentifier(value: unknown): string | undefined {
  if (typeof value === "string") {
    const normalized = value.trim();
    return normalized && /^[A-Za-z0-9_-]+$/.test(normalized)
      ? normalized
      : undefined;
  }
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  return undefined;
}

function readFiniteNumber(value: unknown): number | undefined {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(number) ? number : undefined;
}

function readSafeMessage(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return normalized ? normalized.slice(0, 160) : undefined;
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function assignString<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value !== "string") return;
  const normalized = value.trim();
  if (normalized) target[key] = normalized as T[K];
}

function assignIdentifier<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  const identifier = readIdentifier(value);
  if (identifier) target[key] = identifier as T[K];
}

function assignNumber<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  const number = readFiniteNumber(value);
  if (number !== undefined && number >= 0) target[key] = number as T[K];
}

function assignUrl<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  const url = readRemoteUrl(value);
  if (url) target[key] = url as T[K];
}

function sanitizeStem(value: string | undefined, fallback: string): string {
  const normalized = (value ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+|\.+$/g, "");
  return normalized || fallback;
}

function resolveOutputDir(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new TypeError("TikWM output directory must not be empty");
  }
  return resolve(normalized);
}

function normalizeBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("TikWM base URL must be a valid HTTP or HTTPS URL");
  }
  if (
    !url.hostname ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new TypeError("TikWM base URL must be a valid HTTP or HTTPS URL");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function normalizeHost(value: string): string {
  return value.toLowerCase().replace(/^www\./, "");
}

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}
