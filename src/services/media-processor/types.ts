export const sharpImageFormats = ["jpeg", "png", "webp", "avif", "tiff"] as const;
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
