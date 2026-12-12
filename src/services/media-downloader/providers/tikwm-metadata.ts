import type {
  TikwmAuthor,
  TikwmEngagement,
  TikwmImage,
  TikwmMetadata,
  TikwmMusic,
  TikwmVideo,
} from "../types.ts";

import { readRemoteUrl } from "./tikwm-urls.ts";

export function parseResponse(payload: unknown): TikwmMetadata {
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

  return parseMetadata(
    requireRecord(root.data, "TikWM returned invalid metadata"),
  );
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
  const normalized = value.replace(/\p{Cc}/gu, " ").trim();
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
