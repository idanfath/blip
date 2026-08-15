export const sharpImageFormats = [
  "jpeg",
  "png",
  "webp",
  "avif",
  "tiff",
] as const;
export type SharpImageFormat = (typeof sharpImageFormats)[number];

export const imageConvertFormats = [...sharpImageFormats, "heic"] as const;
export type ImageConvertFormat = (typeof imageConvertFormats)[number];

export const imageResizeFits = [
  "cover",
  "contain",
  "fill",
  "inside",
  "outside",
] as const;
export type ImageResizeFit = (typeof imageResizeFits)[number];

export const mediaVideoFormats = ["mp4", "webm"] as const;
export type MediaVideoFormat = (typeof mediaVideoFormats)[number];

export const mediaAudioFormats = ["mp3", "m4a", "opus", "flac", "wav"] as const;
export type MediaAudioFormat = (typeof mediaAudioFormats)[number];

export const mediaConvertFormats = [
  ...mediaVideoFormats,
  ...mediaAudioFormats,
] as const;
export type MediaConvertFormat = (typeof mediaConvertFormats)[number];

export const mediaCompressionLevels = ["light", "balanced", "strong"] as const;
export type MediaCompressionLevel = (typeof mediaCompressionLevels)[number];

export const mediaSplitStrategies = ["fixed", "silence-before"] as const;
export type MediaSplitStrategy = (typeof mediaSplitStrategies)[number];

export const mediaRemuxFormats = ["mp4", "mkv", "webm"] as const;
export type MediaRemuxFormat = (typeof mediaRemuxFormats)[number];

export const mediaThumbnailFormats = ["jpeg", "png"] as const;
export type MediaThumbnailFormat = (typeof mediaThumbnailFormats)[number];

export const rembgModels = [
  "u2net",
  "u2netp",
  "u2net_human_seg",
  "u2net_cloth_seg",
  "silueta",
  "isnet-general-use",
  "isnet-anime",
  "birefnet-general",
  "birefnet-general-lite",
  "birefnet-portrait",
  "birefnet-dis",
  "birefnet-hrsod",
  "birefnet-cod",
  "birefnet-massive",
  "bria-rmbg",
] as const;
export type RembgModel = (typeof rembgModels)[number];

export const backgroundRemovalProviders = ["rembg", "removebg"] as const;
export type BackgroundRemovalProvider =
  (typeof backgroundRemovalProviders)[number];

type ImageTransformDestination = {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
};

type MediaTransformDestination = {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
};

export type ConvertMediaRequest = MediaTransformDestination & {
  inputPath: string;
  format: MediaConvertFormat;
  trimSilence?: boolean;
  signal?: AbortSignal;
};

export type CompressMediaRequest = MediaTransformDestination & {
  inputPath: string;
  level?: MediaCompressionLevel;
};

export type InspectMediaRequest = {
  inputPath: string;
};

export type TrimMediaRequest = MediaTransformDestination & {
  inputPath: string;
  startSeconds: number;
  endSeconds: number;
  format?: MediaConvertFormat;
  signal?: AbortSignal;
};

export type SplitMediaRequest = {
  inputPath: string;
  targetDurationSeconds: number;
  strategy?: MediaSplitStrategy;
  searchWindowSeconds?: number;
  minimumSilenceSeconds?: number;
  silenceThresholdDb?: number;
  outputDir?: string;
  overwrite?: boolean;
  signal?: AbortSignal;
};

export type RemuxMediaRequest = MediaTransformDestination & {
  inputPath: string;
  format: MediaRemuxFormat;
};

export type ThumbnailMediaRequest = Omit<
  MediaTransformDestination,
  "replace"
> & {
  inputPath: string;
  timestampSeconds: number;
  format?: MediaThumbnailFormat;
};

export type ResizeMediaRequest = MediaTransformDestination & {
  inputPath: string;
  width?: number;
  height?: number;
  format?: MediaVideoFormat;
};

export type CropMediaRequest = MediaTransformDestination & {
  inputPath: string;
  left: number;
  top: number;
  width: number;
  height: number;
  format?: MediaVideoFormat;
};

export type RotateMediaRequest = MediaTransformDestination & {
  inputPath: string;
  degrees: number;
  format?: MediaVideoFormat;
};

export type CompressImageRequest = ImageTransformDestination & {
  inputPath: string;
  quality?: number;
};

export type ConvertImageRequest = ImageTransformDestination & {
  inputPath: string;
  format: ImageConvertFormat;
  quality?: number;
};

export type ResizeImageRequest = ImageTransformDestination & {
  inputPath: string;
  width?: number;
  height?: number;
  fit?: ImageResizeFit;
};

export type CropImageRequest = ImageTransformDestination & {
  inputPath: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type RotateImageRequest = ImageTransformDestination & {
  inputPath: string;
  degrees: number;
};

export type InspectImageRequest = {
  inputPath: string;
};

export type RemoveImageBackgroundRequest = ImageTransformDestination & {
  inputPath: string;
  provider?: BackgroundRemovalProvider;
  model?: RembgModel;
};

export type ProviderRemoveImageBackgroundRequest = Omit<
  RemoveImageBackgroundRequest,
  "provider"
>;

export type ImageTransformOperation =
  | "compress"
  | "convert"
  | "resize"
  | "crop"
  | "rotate";

export type ImageTransformResult = {
  provider: "sharp" | "libheif";
  operation: ImageTransformOperation;
  inputPath: string;
  outputPath: string;
  format: ImageConvertFormat;
  width?: number;
  height?: number;
  sizeBytes: number;
  durationMs?: number;
};

export type InspectImageResult = {
  provider: "sharp";
  inputPath: string;
  format: string;
  mediaType?: string;
  width?: number;
  height?: number;
  channels?: number;
  colorSpace?: string;
  density?: number;
  pages?: number;
  orientation?: number;
  hasAlpha?: boolean;
  sizeBytes: number;
};

export type RemoveImageBackgroundResult = {
  provider: BackgroundRemovalProvider;
  operation: "removeBackground";
  inputPath: string;
  outputPath: string;
  format: "png";
  model?: RembgModel;
  sizeBytes: number;
  durationMs: number;
};

export type MediaStreamInfo = {
  index: number;
  type: "video" | "audio" | "subtitle" | "data" | "attachment" | "unknown";
  codec: string;
  profile?: string;
  durationSeconds?: number;
  bitrate?: number;
  language?: string;
  width?: number;
  height?: number;
  pixelFormat?: string;
  framesPerSecond?: number;
  attachedPicture?: boolean;
  sampleRate?: number;
  channels?: number;
  channelLayout?: string;
};

export type InspectMediaResult = {
  provider: "ffmpeg";
  inputPath: string;
  formats: string[];
  formatName?: string;
  durationSeconds?: number;
  bitrate?: number;
  sizeBytes: number;
  streams: MediaStreamInfo[];
  durationMs: number;
};

export type MediaTransformResult = {
  provider: "ffmpeg";
  operation:
    | "convert"
    | "compress"
    | "trim"
    | "remux"
    | "thumbnail"
    | "resize"
    | "crop"
    | "rotate";
  inputPath: string;
  outputPath: string;
  format: MediaConvertFormat | MediaRemuxFormat | MediaThumbnailFormat;
  sizeBytes: number;
  inputSizeBytes: number;
  compressionLevel?: MediaCompressionLevel;
  startSeconds?: number;
  endSeconds?: number;
  timestampSeconds?: number;
  durationMs: number;
};

export type MediaSplitManifestPart = {
  index: number;
  file: string;
  startMs: number;
  endMs: number;
  durationMs: number;
};

export type MediaSplitManifest = {
  version: 1;
  inputPath: string;
  format: MediaAudioFormat;
  strategy: MediaSplitStrategy;
  targetDurationMs: number;
  searchWindowMs: number;
  minimumSilenceMs: number;
  silenceThresholdDb: number;
  parts: MediaSplitManifestPart[];
};

export type SplitMediaResult = {
  provider: "ffmpeg";
  operation: "split";
  inputPath: string;
  outputDir: string;
  outputPaths: string[];
  manifestPath: string;
  manifest: MediaSplitManifest;
  durationMs: number;
};

export type RembgDiagnostic = {
  name: "rembg";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export type LibheifDiagnostic = {
  name: "libheif-decoder" | "libheif-encoder";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export type FfmpegDiagnostic = {
  name: "ffmpeg" | "ffprobe";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export interface ImageCompressor {
  compress(request: CompressImageRequest): Promise<ImageTransformResult>;
}

export interface ImageConverter {
  convert(request: ConvertImageRequest): Promise<ImageTransformResult>;
}

export interface HeicConverter extends ImageConverter {
  diagnose(): Promise<LibheifDiagnostic[]>;
}

export interface ImageResizer {
  resize(request: ResizeImageRequest): Promise<ImageTransformResult>;
}

export interface ImageCropper {
  crop(request: CropImageRequest): Promise<ImageTransformResult>;
}

export interface ImageRotator {
  rotate(request: RotateImageRequest): Promise<ImageTransformResult>;
}

export interface ImageInspector {
  inspect(request: InspectImageRequest): Promise<InspectImageResult>;
}

export interface ImageBackgroundRemover {
  removeBackground(
    request: ProviderRemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult>;
}
