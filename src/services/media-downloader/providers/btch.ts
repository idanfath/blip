import { basename, extname, join, resolve } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import { defaultBtchConfig, type BtchConfig } from "../config.ts";
import {
  mediaItemIsSelected,
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import type {
  BtchDownloadRequest,
  BtchDownloadResult,
  BtchMetadata,
  BtchMetadataRequest,
  BtchMetadataResult,
  BtchPlatform,
  BtchSpotifyFormat,
  BtchSpotifyMetadata,
  BtchThreadsMediaItem,
  BtchThreadsMetadata,
  BtchXiaohongshuDownload,
  BtchXiaohongshuMetadata,
  MediaItemRange,
} from "../types.ts";

const btchClientVersion = "6.0.37";

const endpointByPlatform: Record<BtchPlatform, string> = {
  xiaohongshu: "rednote",
  threads: "threads",
  spotify: "spotify",
};

type ResolvedBtchMetadata = {
  platform: BtchPlatform;
  metadata: BtchMetadata;
  id: string;
};

type MediaDownload = {
  url: string;
  fileName: string;
};

export class BtchProvider {
  readonly config: BtchConfig;

  constructor(
    config: BtchConfig = defaultBtchConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {
    this.config = {
      ...config,
      baseUrl: normalizeBaseUrl(config.baseUrl),
    };
  }

  async download(request: BtchDownloadRequest): Promise<BtchDownloadResult> {
    const startedAt = performance.now();
    const requestedItemSelection = request.itemSelection
      ? normalizeMediaItemSelection(request.itemSelection)
      : undefined;
    const itemExclusion = request.itemExclusion
      ? normalizeMediaItemSelection(request.itemExclusion)
      : undefined;
    const hasItemFilter =
      requestedItemSelection !== undefined || itemExclusion !== undefined;
    if (hasItemFilter && detectBtchPlatform(request.url) !== "threads") {
      throw new TypeError(
        "media item selection is supported only for Threads downloads",
      );
    }
    const resolvedMetadata = await this.resolveMetadata(request.url);
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);
    const availableMedia = selectMedia(resolvedMetadata);
    const itemSelection = hasItemFilter
      ? resolveMediaItemSelection(
          availableMedia.length,
          requestedItemSelection,
          itemExclusion,
        )
      : undefined;
    const media = itemSelection
      ? selectMediaItems(availableMedia, itemSelection)
      : availableMedia;
    const outputPaths: string[] = [];

    for (const item of media) {
      outputPaths.push(await this.downloadMedia(item, outputDir));
    }

    const result: BtchDownloadResult = {
      provider: "btch",
      platform: resolvedMetadata.platform,
      outputDir,
      outputPaths,
      durationMs: elapsedMs(startedAt),
    };

    if (request.writeMetadata) {
      await writeUniqueFile(
        outputDir,
        `${metadataFileStem(resolvedMetadata)}.json`,
        `${JSON.stringify(resolvedMetadata.metadata, null, 2)}\n`,
      );
      result.metadata = resolvedMetadata.metadata;
      result.metadataFileWritten = true;
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  async getMetadata(request: BtchMetadataRequest): Promise<BtchMetadataResult> {
    const startedAt = performance.now();
    const resolvedMetadata = await this.resolveMetadata(request.url);
    const result: BtchMetadataResult = {
      provider: "btch",
      platform: resolvedMetadata.platform,
      metadata: resolvedMetadata.metadata,
      durationMs: elapsedMs(startedAt),
    };

    if (request.outputDir !== undefined) {
      const outputDir = resolveRequiredOutputDir(request.outputDir);
      result.outputPath = await writeUniqueFile(
        outputDir,
        `${metadataFileStem(resolvedMetadata)}.json`,
        `${JSON.stringify(resolvedMetadata.metadata, null, 2)}\n`,
      );
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  private async resolveMetadata(url: string): Promise<ResolvedBtchMetadata> {
    const platform = detectBtchPlatform(url);

    if (!platform) {
      throw new TypeError(
        "BTCH supports Xiaohongshu posts, Threads posts, and Spotify tracks",
      );
    }

    const sourceUrl =
      platform === "threads" ? await this.resolveThreadsUrl(url) : url.trim();
    const endpoint = endpointByPlatform[platform];
    const requestUrl = new URL(`${this.config.baseUrl}/${endpoint}`);
    requestUrl.searchParams.set("url", sourceUrl);

    let response: Response;

    try {
      response = await fetchWithTimeout(
        requestUrl,
        {
          headers: {
            "Content-Type": "application/json",
            "User-Agent": `btch/${btchClientVersion}`,
            "X-Client-Version": btchClientVersion,
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("BTCH metadata request timed out");
      }

      throw new Error("BTCH metadata request failed");
    }

    if (!response.ok) {
      throw new Error(
        `BTCH metadata request failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("BTCH returned invalid metadata JSON");
    }

    if (isRecord(payload) && payload.status === false) {
      throw new Error("BTCH returned an unsuccessful response");
    }

    switch (platform) {
      case "xiaohongshu": {
        const metadata = parseXiaohongshu(payload);
        return {
          platform,
          metadata,
          id: metadata.noteId ?? urlId(sourceUrl, platform),
        };
      }
      case "threads": {
        const metadata = await this.enrichThreadsMetadata(
          sourceUrl,
          parseThreads(payload),
        );
        return {
          platform,
          metadata,
          id: urlId(sourceUrl, platform),
        };
      }
      case "spotify":
        return {
          platform,
          metadata: parseSpotify(payload),
          id: urlId(sourceUrl, platform),
        };
    }
  }

  private async resolveThreadsUrl(value: string): Promise<string> {
    let current = new URL(value.trim());

    for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
      if (isThreadsPostUrl(current)) {
        return current.toString();
      }

      if (!isThreadsResolvableUrl(current)) {
        throw new TypeError("Threads URL does not resolve to a public post");
      }

      let response: Response;

      try {
        response = await fetchWithTimeout(
          current,
          {
            redirect: "manual",
            headers: {
              Accept: "text/html,application/xhtml+xml",
              "User-Agent": "Mozilla/5.0 blip",
            },
          },
          this.config.timeoutMs,
          this.fetchFn,
        );
      } catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new Error("Threads share URL resolution timed out");
        }
        throw new Error("Threads share URL resolution failed");
      }

      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel().catch(() => {});
        const next = new URL(location, current);
        if (!isThreadsHost(next.hostname)) {
          throw new Error("Threads share URL redirected outside Threads");
        }
        current = next;
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new Error(
          `Threads share URL resolution failed with status ${response.status}`,
        );
      }

      const html = await response.text();
      const canonical = readThreadsCanonicalUrl(html);
      if (canonical && isThreadsPostUrl(canonical)) {
        return canonical.toString();
      }
      break;
    }

    throw new TypeError("Threads URL does not resolve to a public post");
  }

  private async enrichThreadsMetadata(
    sourceUrl: string,
    metadata: BtchThreadsMetadata,
  ): Promise<BtchThreadsMetadata> {
    const shortcode = threadsPostId(new URL(sourceUrl));
    if (!shortcode) {
      return metadata;
    }

    const embedUrl = new URL(
      `/t/${encodeURIComponent(shortcode)}/embed/`,
      "https://www.threads.com",
    );

    try {
      const response = await fetchWithTimeout(
        embedUrl,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml",
            "User-Agent": "Mozilla/5.0 blip",
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return metadata;
      }

      const html = await response.text();
      if (html.length > 2_000_000) {
        return metadata;
      }

      const embedMedia = readThreadsEmbedMedia(html);
      if (embedMedia.length === 0) {
        return metadata;
      }

      const media = deduplicateThreadsMedia([...embedMedia, ...metadata.media]);
      const firstImage = media.find((item) => item.type === "image");
      const firstVideo = media.find((item) => item.type === "video");

      return {
        ...metadata,
        type: media[0]?.type ?? metadata.type,
        image: firstImage?.url ?? metadata.image,
        video: firstVideo?.url ?? metadata.video,
        downloadUrl: media[0]?.url ?? metadata.downloadUrl,
        media,
      };
    } catch {
      return metadata;
    }
  }

  private async downloadMedia(
    media: MediaDownload,
    outputDir: string,
  ): Promise<string> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        media.url,
        {},
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("BTCH media download timed out");
      }

      throw new Error("BTCH media download failed");
    }

    if (!response.ok) {
      throw new Error(
        `BTCH media download failed with status ${response.status}`,
      );
    }

    return writeUniqueFile(
      outputDir,
      media.fileName,
      new Uint8Array(await response.arrayBuffer()),
    );
  }
}

export function detectBtchPlatform(value: string): BtchPlatform | undefined {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }

  if (!url.hostname || !["http:", "https:"].includes(url.protocol)) {
    return undefined;
  }

  const host = normalizeHost(url.hostname);
  const segments = url.pathname.split("/").filter(Boolean);

  if (isThreadsHost(host)) {
    const postIndex = segments.findIndex(
      (segment) => segment.toLowerCase() === "post",
    );
    const isPost = postIndex >= 0 && Boolean(segments[postIndex + 1]);
    const isShortLink =
      segments[0]?.toLowerCase() === "t" && Boolean(segments[1]);
    const isShareLink = segments[0]?.toLowerCase() === "share";
    return isPost || isShortLink || isShareLink ? "threads" : undefined;
  }

  if (isHost(host, "xhslink.com")) {
    return segments.length > 0 ? "xiaohongshu" : undefined;
  }

  if (isHost(host, "xiaohongshu.com")) {
    const first = segments[0]?.toLowerCase();
    const second = segments[1]?.toLowerCase();
    const hasPost =
      (first === "explore" && Boolean(segments[1])) ||
      (first === "discovery" && second === "item" && Boolean(segments[2]));
    return hasPost ? "xiaohongshu" : undefined;
  }

  if (host === "open.spotify.com") {
    const trackIndex = segments[0]?.toLowerCase().startsWith("intl-") ? 1 : 0;
    return segments[trackIndex]?.toLowerCase() === "track" &&
      Boolean(segments[trackIndex + 1])
      ? "spotify"
      : undefined;
  }

  return undefined;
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

function readThreadsEmbedMedia(html: string): BtchThreadsMediaItem[] {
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

function deduplicateThreadsMedia(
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

function readThreadsCanonicalUrl(html: string): URL | undefined {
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

function isThreadsPostUrl(url: URL): boolean {
  if (!isThreadsHost(url.hostname)) {
    return false;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const postIndex = segments.findIndex(
    (segment) => segment.toLowerCase() === "post",
  );
  return postIndex >= 1 && Boolean(segments[postIndex + 1]);
}

function isThreadsResolvableUrl(url: URL): boolean {
  if (!isThreadsHost(url.hostname)) {
    return false;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const first = segments[0]?.toLowerCase();
  return (first === "t" && Boolean(segments[1])) || first === "share";
}

function threadsPostId(url: URL): string | undefined {
  const segments = url.pathname.split("/").filter(Boolean);
  const postIndex = segments.findIndex(
    (segment) => segment.toLowerCase() === "post",
  );
  if (postIndex >= 0) {
    return segments[postIndex + 1];
  }
  return segments[0]?.toLowerCase() === "t" ? segments[1] : undefined;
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

function selectMediaItems(
  media: readonly MediaDownload[],
  selection: readonly MediaItemRange[],
): MediaDownload[] {
  return media.filter((_, index) => mediaItemIsSelected(index + 1, selection));
}

function selectMedia(resolved: ResolvedBtchMetadata): MediaDownload[] {
  switch (resolved.metadata.platform) {
    case "threads": {
      const media = resolved.metadata.media;
      if (media.length === 0) {
        throw new Error(
          "BTCH Threads response did not include downloadable media",
        );
      }

      return media.map((item, index) => {
        const fallback = item.type === "video" ? ".mp4" : ".jpg";
        const suffix = media.length > 1 ? `-${index + 1}` : "";
        return {
          url: item.url,
          fileName: `threads-${resolved.id}${suffix}${extensionFromUrl(item.url, fallback)}`,
        };
      });
    }
    case "xiaohongshu": {
      if (resolved.metadata.downloads.length > 0) {
        const selected = selectBestXiaohongshuDownload(
          resolved.metadata.downloads,
        );
        return [
          {
            url: selected.url,
            fileName: `xiaohongshu-${resolved.id}${extensionFromUrl(selected.url, ".mp4")}`,
          },
        ];
      }

      if (resolved.metadata.images.length === 0) {
        throw new Error(
          "BTCH Xiaohongshu response did not include downloadable media",
        );
      }

      return resolved.metadata.images.map((url, index) => ({
        url,
        fileName: `xiaohongshu-${resolved.id}-${index + 1}${extensionFromUrl(url, ".jpg")}`,
      }));
    }
    case "spotify": {
      const selected = selectBestSpotifyFormat(resolved.metadata.formats);
      const extension = normalizeExtension(selected.extension) ?? ".mp3";
      return [
        {
          url: selected.url,
          fileName: `spotify-${resolved.id}${extension}`,
        },
      ];
    }
  }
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

function selectBestXiaohongshuDownload(
  downloads: readonly BtchXiaohongshuDownload[],
): BtchXiaohongshuDownload {
  return [...downloads].sort(
    (left, right) => qualityScore(right.quality) - qualityScore(left.quality),
  )[0]!;
}

function selectBestSpotifyFormat(
  formats: readonly BtchSpotifyFormat[],
): BtchSpotifyFormat {
  return [...formats].sort(
    (left, right) => qualityScore(right.quality) - qualityScore(left.quality),
  )[0]!;
}

function qualityScore(value: string | undefined): number {
  const match = value?.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function readUrlArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.flatMap((item) => {
        const url = readNetworkUrl(item);
        return url ? [url] : [];
      })
    : [];
}

function readNetworkUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      url.hostname &&
      !url.username &&
      !url.password &&
      !isLocalHost(url.hostname)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

function urlId(value: string, platform: BtchPlatform): string {
  const url = new URL(value.trim());
  const segments = url.pathname.split("/").filter(Boolean);

  if (platform === "threads") {
    return sanitizeStem(threadsPostId(url), "threads");
  }

  if (platform === "spotify") {
    const trackIndex = segments[0]?.toLowerCase().startsWith("intl-") ? 1 : 0;
    return sanitizeStem(segments[trackIndex + 1], "spotify");
  }

  return sanitizeStem(segments.at(-1), "xiaohongshu");
}

function metadataFileStem(resolved: ResolvedBtchMetadata): string {
  return `${resolved.platform}-${sanitizeStem(resolved.id, "metadata")}`;
}

function sanitizeStem(value: string | undefined, fallback: string): string {
  const normalized = (value ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+|\.+$/g, "");
  return normalized || fallback;
}

function extensionFromUrl(value: string, fallback: string): string {
  try {
    return normalizeExtension(extname(new URL(value).pathname)) ?? fallback;
  } catch {
    return fallback;
  }
}

function normalizeExtension(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.startsWith(".")
    ? value.toLowerCase()
    : `.${value.toLowerCase()}`;
  return /^\.[a-z0-9]{1,8}$/.test(normalized) ? normalized : undefined;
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
      if (!isFileExistsError(error)) {
        throw error;
      }
    }
  }
}

function resolveRequiredOutputDir(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new TypeError("metadata output directory must not be empty");
  }
  return resolve(normalized);
}

function normalizeBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("BTCH base URL must be a valid HTTP or HTTPS URL");
  }

  if (!url.hostname || !["http:", "https:"].includes(url.protocol)) {
    throw new TypeError("BTCH base URL must be a valid HTTP or HTTPS URL");
  }

  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function normalizeHost(value: string): string {
  return value.toLowerCase().replace(/^www\./, "");
}

function isLocalHost(value: string): boolean {
  const host = value.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1"
  ) {
    return true;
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

function isThreadsHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return isHost(normalized, "threads.com") || isHost(normalized, "threads.net");
}

function isHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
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

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}
