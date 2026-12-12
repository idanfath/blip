import { extname } from "node:path";

import {
  mediaAudioFormats,
  mediaCompressionLevels,
  mediaConvertFormats,
  mediaRemuxFormats,
  mediaThumbnailFormats,
  mediaVideoFormats,
  type CropMediaRequest,
  type MediaAudioFormat,
  type MediaCompressionLevel,
  type MediaConvertFormat,
  type MediaRemuxFormat,
  type MediaStreamInfo,
  type MediaThumbnailFormat,
  type MediaVideoFormat,
} from "../types.ts";

export function readInputAudioFormat(inputPath: string): MediaAudioFormat {
  const format = extname(inputPath).slice(1).toLowerCase();

  if ((mediaAudioFormats as readonly string[]).includes(format)) {
    return format as MediaAudioFormat;
  }

  throw new TypeError(
    `audio split input must use one of: ${mediaAudioFormats.join(", ")}`,
  );
}

export function validateResizeDimensions(
  width: number | undefined,
  height: number | undefined,
): { width?: number; height?: number } {
  const validatedWidth = validateOptionalEvenPositiveInteger(
    width,
    "media resize width",
  );
  const validatedHeight = validateOptionalEvenPositiveInteger(
    height,
    "media resize height",
  );

  if (validatedWidth === undefined && validatedHeight === undefined) {
    throw new TypeError("media resize requires width or height");
  }

  return { width: validatedWidth, height: validatedHeight };
}

export function validateCrop(request: CropMediaRequest): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  return {
    left: validateNonNegativeInteger(request.left, "media crop left"),
    top: validateNonNegativeInteger(request.top, "media crop top"),
    width: validateEvenPositiveInteger(request.width, "media crop width"),
    height: validateEvenPositiveInteger(request.height, "media crop height"),
  };
}

export function validateCropBounds(
  crop: { left: number; top: number; width: number; height: number },
  stream: MediaStreamInfo,
): void {
  if (stream.width === undefined || stream.height === undefined) {
    throw new Error("ffprobe returned no video dimensions for media crop");
  }

  if (
    crop.width > stream.width ||
    crop.left > stream.width - crop.width ||
    crop.height > stream.height ||
    crop.top > stream.height - crop.height
  ) {
    throw new TypeError(
      "media crop rectangle must fit within video dimensions",
    );
  }
}

function validateOptionalEvenPositiveInteger(
  value: number | undefined,
  label: string,
): number | undefined {
  return value === undefined
    ? undefined
    : validateEvenPositiveInteger(value, label);
}

function validateEvenPositiveInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0 || value % 2 !== 0) {
    throw new TypeError(`${label} must be a positive even integer`);
  }

  return value;
}

function validateNonNegativeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer`);
  }

  return value;
}

export function validateRotationDegrees(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new TypeError(
      "media rotation degrees must be a non-negative finite number",
    );
  }

  return ((value % 360) + 360) % 360;
}

export function validateConvertFormat(value: string): MediaConvertFormat {
  if ((mediaConvertFormats as readonly string[]).includes(value)) {
    return value as MediaConvertFormat;
  }

  throw new TypeError(
    `media format must be one of: ${mediaConvertFormats.join(", ")}`,
  );
}

export function validateCompressionLevel(value: string): MediaCompressionLevel {
  if ((mediaCompressionLevels as readonly string[]).includes(value)) {
    return value as MediaCompressionLevel;
  }

  throw new TypeError(
    `media compression level must be one of: ${mediaCompressionLevels.join(", ")}`,
  );
}

export function validateVideoFormat(value: string): MediaVideoFormat {
  if ((mediaVideoFormats as readonly string[]).includes(value)) {
    return value as MediaVideoFormat;
  }

  throw new TypeError(
    `media video format must be one of: ${mediaVideoFormats.join(", ")}`,
  );
}

export function validateRemuxFormat(value: string): MediaRemuxFormat {
  if ((mediaRemuxFormats as readonly string[]).includes(value)) {
    return value as MediaRemuxFormat;
  }

  throw new TypeError(
    `media remux format must be one of: ${mediaRemuxFormats.join(", ")}`,
  );
}

export function validateThumbnailFormat(value: string): MediaThumbnailFormat {
  if ((mediaThumbnailFormats as readonly string[]).includes(value)) {
    return value as MediaThumbnailFormat;
  }

  throw new TypeError(
    `media thumbnail format must be one of: ${mediaThumbnailFormats.join(", ")}`,
  );
}
