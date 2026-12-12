import {
  mediaItemIsSelected,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import type {
  MediaItemRange,
  TikwmDownloadRequest,
  TikwmMetadata,
  TikwmVideoQuality,
} from "../types.ts";

export type TikwmDownloadItem = {
  type: "video" | "image" | "music";
  url: string;
  index?: number;
  quality?: TikwmVideoQuality;
};

export function selectPrimaryMedia(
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

export function selectMusic(metadata: TikwmMetadata): TikwmDownloadItem {
  if (!metadata.music) {
    throw new Error("TikWM response did not include source music");
  }
  return { type: "music", url: metadata.music.url };
}

export function validateMusicOptions(request: TikwmDownloadRequest): void {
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
