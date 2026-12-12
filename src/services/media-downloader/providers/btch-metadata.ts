import { basename } from "node:path";
import type {
  BtchMetadata,
  BtchPlatform,
  BtchSpotifyFormat,
  BtchSpotifyMetadata,
  BtchThreadsMediaItem,
  BtchThreadsMetadata,
  BtchXiaohongshuDownload,
  BtchXiaohongshuMetadata,
} from "../types.ts";
import { readNetworkUrl } from "./btch-urls.ts";

export function parseMetadata(
  platform: BtchPlatform,
  payload: unknown,
): BtchMetadata {
  if (isRecord(payload) && payload.status === false) {
    throw new Error("BTCH returned an unsuccessful response");
  }

  switch (platform) {
    case "xiaohongshu":
      return parseXiaohongshu(payload);
    case "threads":
      return parseThreads(payload);
    case "spotify":
      return parseSpotify(payload);
  }
}

function parseXiaohongshu(payload: unknown): BtchXiaohongshuMetadata {
  const root = requireRecord(
    payload,
    "BTCH returned invalid Xiaohongshu metadata",
  );
  const raw = isRecord(root.result) ? root.result : root;
  const images = readUrlArray(raw.images);
  const downloads = readXiaohongshuDownloads(raw.downloads);
  const metadata: BtchXiaohongshuMetadata = {
    platform: "xiaohongshu",
    images,
    downloads,
  };

  assignString(metadata, "noteId", raw.noteId);
  assignString(metadata, "title", raw.title);
  assignString(metadata, "description", raw.desc);
  assignString(metadata, "keywords", raw.keywords);
  assignString(metadata, "duration", raw.duration);

  if (isRecord(raw.author)) {
    const author: NonNullable<BtchXiaohongshuMetadata["author"]> = {};
    assignString(author, "id", raw.author.id);
    assignString(author, "nickname", raw.author.nickname);
    assignString(author, "avatar", readNetworkUrl(raw.author.avatar));
    assignString(author, "profileUrl", readNetworkUrl(raw.author.profileUrl));
    if (Object.keys(author).length > 0) {
      metadata.author = author;
    }
  }

  if (isRecord(raw.engagement)) {
    const engagement: NonNullable<BtchXiaohongshuMetadata["engagement"]> = {};
    assignNumber(engagement, "likes", raw.engagement.likes);
    assignNumber(engagement, "comments", raw.engagement.comments);
    assignNumber(engagement, "collects", raw.engagement.collects);
    assignNumber(engagement, "shares", raw.engagement.shares);
    if (Object.keys(engagement).length > 0) {
      metadata.engagement = engagement;
    }
  }

  if (!metadata.noteId && images.length === 0 && downloads.length === 0) {
    throw new Error("BTCH returned invalid Xiaohongshu metadata");
  }

  return metadata;
}

function parseThreads(payload: unknown): BtchThreadsMetadata {
  const root = requireRecord(payload, "BTCH returned invalid Threads metadata");
  const raw = isRecord(root.result) ? root.result : root;
  const type = raw.type;

  if (type !== "image" && type !== "video") {
    throw new Error("BTCH returned invalid Threads metadata");
  }

  const image = readNetworkUrl(raw.image);
  const video = readNetworkUrl(raw.video);
  const downloadUrl = readNetworkUrl(raw.download);
  const primaryUrl = type === "video" ? video : (downloadUrl ?? image);

  if (!primaryUrl) {
    throw new Error("BTCH returned invalid Threads metadata");
  }

  const metadata: BtchThreadsMetadata = {
    platform: "threads",
    type,
    media: [{ type, url: primaryUrl }],
  };

  if (image) metadata.image = image;
  if (video) metadata.video = video;
  if (downloadUrl) metadata.downloadUrl = downloadUrl;

  return metadata;
}

export function readThreadsEmbedMedia(html: string): BtchThreadsMediaItem[] {
  const matches: Array<{ index: number; item: BtchThreadsMediaItem }> = [];
  const imagePattern =
    /<div class="MediaScrollImageContainer"[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*>/g;
  const videoPattern = /<(?:video|source)\b[^>]*\bsrc="([^"]+)"[^>]*>/g;

  for (const match of html.matchAll(imagePattern)) {
    const url = readNetworkUrl(decodeHtmlAttribute(match[1] ?? ""));
    if (url && match.index !== undefined) {
      matches.push({ index: match.index, item: { type: "image", url } });
    }
  }

  for (const match of html.matchAll(videoPattern)) {
    const url = readNetworkUrl(decodeHtmlAttribute(match[1] ?? ""));
    if (url && match.index !== undefined) {
      matches.push({ index: match.index, item: { type: "video", url } });
    }
  }

  return deduplicateThreadsMedia(
    matches
      .sort((left, right) => left.index - right.index)
      .map(({ item }) => item),
  );
}

export function deduplicateThreadsMedia(
  media: readonly BtchThreadsMediaItem[],
): BtchThreadsMediaItem[] {
  const seen = new Set<string>();
  const result: BtchThreadsMediaItem[] = [];

  for (const item of media) {
    const identity = threadsMediaIdentity(item.url);
    if (seen.has(identity)) {
      continue;
    }
    seen.add(identity);
    result.push(item);
  }

  return result;
}

function threadsMediaIdentity(value: string): string {
  try {
    const url = new URL(value);
    return basename(url.pathname) || url.pathname;
  } catch {
    return value;
  }
}

function decodeHtmlAttribute(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&#([0-9]+);/g, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 10)),
    );
}

export function readThreadsCanonicalUrl(html: string): URL | undefined {
  const match = html.match(
    /<link\b[^>]*\brel="canonical"[^>]*\bhref="([^"]+)"[^>]*>/i,
  );
  const value = match?.[1];
  if (!value) {
    return undefined;
  }

  try {
    return new URL(decodeHtmlAttribute(value).replace(/&#064;/g, "@"));
  } catch {
    return undefined;
  }
}

function parseSpotify(payload: unknown): BtchSpotifyMetadata {
  const root = requireRecord(payload, "BTCH returned invalid Spotify metadata");
  const raw = isRecord(root.res_data)
    ? root.res_data
    : isRecord(root.result)
      ? root.result
      : root;
  const formats = readSpotifyFormats(raw.formats);
  const metadata: BtchSpotifyMetadata = {
    platform: "spotify",
    formats,
  };

  assignString(metadata, "title", raw.title);
  assignString(metadata, "thumbnail", readNetworkUrl(raw.thumbnail));
  assignNumber(metadata, "durationSeconds", raw.duration);

  if (formats.length === 0) {
    throw new Error("BTCH returned invalid Spotify metadata");
  }

  return metadata;
}

function readXiaohongshuDownloads(value: unknown): BtchXiaohongshuDownload[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const url = readNetworkUrl(item.url);
    if (!url) {
      return [];
    }

    const result: BtchXiaohongshuDownload = { url };
    assignString(result, "quality", item.quality);
    return [result];
  });
}

function readSpotifyFormats(value: unknown): BtchSpotifyFormat[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const url = readNetworkUrl(item.url);
    if (!url) {
      return [];
    }

    const format: BtchSpotifyFormat = { url };
    if (
      typeof item.filesize === "string" ||
      typeof item.filesize === "number"
    ) {
      format.fileSize = item.filesize;
    }
    assignString(format, "quality", item.quality);
    assignString(format, "audioCodec", item.acodec);
    assignString(format, "extension", item.ext);
    assignString(format, "protocol", item.protocol);
    return [format];
  });
}

function readUrlArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.flatMap((item) => {
        const url = readNetworkUrl(item);
        return url ? [url] : [];
      })
    : [];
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
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;

  if (Number.isFinite(number)) {
    target[key] = number as T[K];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
