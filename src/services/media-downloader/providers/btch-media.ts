import { extname } from "node:path";
import { mediaItemIsSelected } from "../item-selection.ts";
import type { BtchMetadata, BtchPlatform, MediaItemRange } from "../types.ts";
import { threadsPostId } from "./btch-urls.ts";

export type ResolvedBtchMetadata = {
  platform: BtchPlatform;
  metadata: BtchMetadata;
  id: string;
};

export type MediaDownload = {
  url: string;
  fileName: string;
};

export function selectMediaItems(
  media: readonly MediaDownload[],
  selection: readonly MediaItemRange[],
): MediaDownload[] {
  return media.filter((_, index) => mediaItemIsSelected(index + 1, selection));
}

export function selectMedia(resolved: ResolvedBtchMetadata): MediaDownload[] {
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
        const selected = selectBestQuality(resolved.metadata.downloads);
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
      const selected = selectBestQuality(resolved.metadata.formats);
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

function selectBestQuality<T extends { quality?: string }>(
  formats: readonly T[],
): T {
  return formats.reduce((best, candidate) =>
    qualityScore(candidate.quality) > qualityScore(best.quality)
      ? candidate
      : best,
  );
}

function qualityScore(value: string | undefined): number {
  const match = value?.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function urlId(value: string, platform: BtchPlatform): string {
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

export function metadataFileStem(resolved: ResolvedBtchMetadata): string {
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
