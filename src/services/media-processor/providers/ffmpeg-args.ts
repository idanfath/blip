import type {
  MediaCompressionLevel,
  MediaConvertFormat,
  MediaThumbnailFormat,
  MediaVideoFormat,
} from "../types.ts";
import type { TimeRange } from "./ffmpeg-ranges.ts";

const compressionPresets = {
  light: { crf: "23", audioBitrate: "160k" },
  balanced: { crf: "28", audioBitrate: "128k" },
  strong: { crf: "32", audioBitrate: "96k" },
} satisfies Record<
  MediaCompressionLevel,
  { crf: string; audioBitrate: string }
>;

export function buildSilenceDetectionArgs(
  inputPath: string,
  thresholdDb: number,
  minimumSilenceSeconds: number,
): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "info",
    "-nostdin",
    "-i",
    inputPath,
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    "-af",
    `silencedetect=noise=${thresholdDb}dB:d=${formatSeconds(minimumSilenceSeconds)}`,
    "-f",
    "null",
    "-",
  ];
}

export function buildConvertArgs(
  inputPath: string,
  outputPath: string,
  format: MediaConvertFormat,
  silenceTrimRange?: TimeRange,
): string[] {
  const audioFilter = silenceTrimRange
    ? buildAudioTrimFilter(silenceTrimRange)
    : undefined;

  return [
    ...ffmpegPrefix(inputPath),
    ...encodingArgs(format, audioFilter),
    outputPath,
  ];
}

export function buildCompressionArgs(
  inputPath: string,
  outputPath: string,
  level: MediaCompressionLevel,
): string[] {
  const preset = compressionPresets[level];
  return [
    ...ffmpegPrefix(inputPath),
    ...mp4Args(preset.crf, preset.audioBitrate),
    outputPath,
  ];
}

export function buildTrimArgs(
  inputPath: string,
  outputPath: string,
  format: MediaConvertFormat,
  { startSeconds, endSeconds }: TimeRange,
): string[] {
  return [
    ...ffmpegPrefix(inputPath, ["-ss", formatSeconds(startSeconds)]),
    "-t",
    formatSeconds(endSeconds - startSeconds),
    ...encodingArgs(format),
    outputPath,
  ];
}

function encodingArgs(
  format: MediaConvertFormat,
  audioFilter?: string,
): string[] {
  switch (format) {
    case "mp4":
      return mp4Args("23", "192k");
    case "webm":
      return webmArgs();
    case "mp3":
      return audioArgs("libmp3lame", ["-q:a", "2"], audioFilter);
    case "m4a":
      return audioArgs("aac", ["-b:a", "192k"], audioFilter);
    case "opus":
      return audioArgs("libopus", ["-b:a", "128k"], audioFilter);
    case "flac":
      return audioArgs("flac", [], audioFilter);
    case "wav":
      return audioArgs("pcm_s16le", [], audioFilter);
  }
}

export function buildRemuxArgs(
  inputPath: string,
  outputPath: string,
): string[] {
  return [
    ...ffmpegPrefix(inputPath),
    "-map",
    "0",
    "-map_metadata",
    "0",
    "-map_chapters",
    "0",
    "-c",
    "copy",
    outputPath,
  ];
}

export function buildThumbnailArgs(
  inputPath: string,
  outputPath: string,
  timestampSeconds: number,
  format: MediaThumbnailFormat,
): string[] {
  const codecArgs =
    format === "jpeg" ? ["-c:v", "mjpeg", "-q:v", "2"] : ["-c:v", "png"];

  return [
    ...ffmpegPrefix(inputPath, ["-ss", formatSeconds(timestampSeconds)]),
    "-map",
    "0:V:0",
    "-frames:v",
    "1",
    "-an",
    "-sn",
    "-dn",
    ...codecArgs,
    outputPath,
  ];
}

export function buildVideoFilterArgs(
  inputPath: string,
  outputPath: string,
  format: MediaVideoFormat,
  filter: string,
): string[] {
  return [
    ...ffmpegPrefix(inputPath),
    "-vf",
    filter,
    ...encodingArgs(format),
    outputPath,
  ];
}

export function buildResizeFilter(width?: number, height?: number): string {
  if (width !== undefined && height !== undefined) {
    return `scale=w=${width}:h=${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`;
  }

  return width !== undefined
    ? `scale=w=${width}:h=-2,setsar=1`
    : `scale=w=-2:h=${height},setsar=1`;
}

export function buildCropFilter(crop: {
  left: number;
  top: number;
  width: number;
  height: number;
}): string {
  return `crop=w=${crop.width}:h=${crop.height}:x=${crop.left}:y=${crop.top}:exact=1,setsar=1`;
}

export function buildRotateFilter(degrees: number): string {
  if (degrees === 0) {
    return "rotate=angle=0:out_w=iw:out_h=ih,setsar=1";
  }
  if (degrees === 90) {
    return "transpose=clock,setsar=1";
  }
  if (degrees === 180) {
    return "hflip,vflip,setsar=1";
  }
  if (degrees === 270) {
    return "transpose=cclock,setsar=1";
  }

  const angle = `${formatSeconds(degrees)}*PI/180`;
  return `rotate=angle=${angle}:out_w=ceil(rotw(${angle})/2)*2:out_h=ceil(roth(${angle})/2)*2:fillcolor=black,setsar=1`;
}

function ffmpegPrefix(
  inputPath: string,
  inputOptions: readonly string[] = [],
): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-n",
    ...inputOptions,
    "-i",
    inputPath,
  ];
}

function mp4Args(crf: string, audioBitrate: string): string[] {
  return [
    "-map",
    "0:V:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    crf,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    audioBitrate,
    "-movflags",
    "+faststart",
  ];
}

function webmArgs(): string[] {
  return [
    "-map",
    "0:V:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "32",
    "-b:v",
    "0",
    "-row-mt",
    "1",
    "-c:a",
    "libopus",
    "-b:a",
    "128k",
  ];
}

function audioArgs(
  codec: string,
  options: readonly string[],
  filter?: string,
): string[] {
  return [
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    ...(filter ? ["-af", filter] : []),
    "-c:a",
    codec,
    ...options,
  ];
}

function buildAudioTrimFilter(range: TimeRange): string {
  return `atrim=start=${formatSeconds(range.startSeconds)}:end=${formatSeconds(range.endSeconds)},asetpts=PTS-STARTPTS`;
}

function formatSeconds(value: number): string {
  return value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}
