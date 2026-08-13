import type { VertexVideoModel } from "./types.ts";

export type VertexVideoConfig = {
  apiKey?: string;
  baseUrl: string;
  defaultModel: VertexVideoModel;
  timeoutMs: number;
};

export type VideoConfig = {
  outputDir: string;
  vertex: VertexVideoConfig;
};

export const defaultVideoConfig: VideoConfig = {
  outputDir: ".",
  vertex: {
    baseUrl: "https://llm.notpa.id/v1",
    defaultModel: "vertex/veo-3.1-fast",
    timeoutMs: 600_000,
  },
};
