import type { BackgroundRemovalProvider } from "./types.ts";

export type RemoveBgConfig = {
  apiKey?: string;
  endpoint: string;
  timeoutMs: number;
};

export type MediaProcessorConfig = {
  defaultBackgroundRemovalProvider?: BackgroundRemovalProvider;
  removebg: RemoveBgConfig;
};

export const defaultRemoveBgConfig: RemoveBgConfig = {
  endpoint: "https://api.remove.bg/v1.0/removebg",
  timeoutMs: 60_000,
};
