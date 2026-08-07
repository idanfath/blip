export const vertexImageModels = [
  "vertex/gemini-3-pro-image",
  "vertex/gemini-3.1-flash-image",
  "vertex/gemini-3.1-flash-lite-image",
] as const;
export type VertexImageModel = (typeof vertexImageModels)[number];

export const imageAspectRatios = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
] as const;
export type ImageAspectRatio = (typeof imageAspectRatios)[number];

export const imageInputExtensions = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".heic",
  ".heif",
] as const;

export const maxImageInputs = 14;
export const maxImageInputBytes = 7 * 1024 * 1024;

export type ImageGenerationInput = {
  content: Blob;
  fileName: string;
};

export type GenerateImageRequest = {
  prompt: string;
  model?: VertexImageModel;
  aspectRatio?: ImageAspectRatio;
  images?: readonly ImageGenerationInput[];
  outputPath?: string;
  overwrite?: boolean;
  signal?: AbortSignal;
};

export type GenerateImageResult = {
  provider: "vertex";
  model: VertexImageModel;
  prompt: string;
  aspectRatio?: ImageAspectRatio;
  inputImageCount: number;
  image: Blob;
  contentType: "image/png";
  outputPath?: string;
  durationMs: number;
};
