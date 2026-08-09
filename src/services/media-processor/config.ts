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

export type MediaProcessorConfig = {
  defaultBackgroundRemovalProvider?: BackgroundRemovalProvider;
  libheif: LibheifConfig;
  removebg: RemoveBgConfig;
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
