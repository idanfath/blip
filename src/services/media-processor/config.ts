import type { BackgroundRemovalProvider } from "./types.ts";

export type RemoveBgConfig = {
  apiKey?: string;
  endpoint: string;
  timeoutMs: number;
};

export type LibheifConfig = {
  decoderBinary: string;
  encoderBinary: string;
  timeoutMs: number;
};

export type FfmpegConfig = {
  binary: string;
  probeBinary: string;
  timeoutMs: number;
};

export type MediaProcessorConfig = {
  defaultBackgroundRemovalProvider?: BackgroundRemovalProvider;
  ffmpeg: FfmpegConfig;
  libheif: LibheifConfig;
  removebg: RemoveBgConfig;
};

export const defaultFfmpegConfig: FfmpegConfig = {
  binary: "ffmpeg",
  probeBinary: "ffprobe",
  timeoutMs: 30 * 60 * 1000,
};

export const defaultLibheifConfig: LibheifConfig = {
  decoderBinary: "heif-dec",
  encoderBinary: "heif-enc",
  timeoutMs: 120_000,
};

export const defaultRemoveBgConfig: RemoveBgConfig = {
  endpoint: "https://api.remove.bg/v1.0/removebg",
  timeoutMs: 60_000,
};
