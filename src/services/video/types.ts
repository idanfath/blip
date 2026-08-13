export const vertexVideoModels = [
  "vertex/veo-3.1",
  "vertex/veo-3.1-fast",
  "vertex/veo-3.1-lite",
] as const;
export type VertexVideoModel = (typeof vertexVideoModels)[number];

export const videoGenerationSeconds = [4, 6, 8] as const;
export type VideoGenerationSeconds = (typeof videoGenerationSeconds)[number];

export const videoAspectRatios = ["16:9", "9:16"] as const;
export type VideoAspectRatio = (typeof videoAspectRatios)[number];

export type GenerateVideoRequest = {
  prompt: string;
  model?: VertexVideoModel;
  seconds?: VideoGenerationSeconds;
  aspectRatio?: VideoAspectRatio;
  outputPath?: string;
  overwrite?: boolean;
  signal?: AbortSignal;
};

export type GenerateVideoResult = {
  provider: "vertex";
  model: VertexVideoModel;
  prompt: string;
  seconds: VideoGenerationSeconds;
  aspectRatio: VideoAspectRatio;
  video: Blob;
  contentType: "video/mp4";
  outputPath?: string;
  durationMs: number;
};
