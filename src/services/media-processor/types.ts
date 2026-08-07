export const sharpImageFormats = ["jpeg", "png", "webp", "avif", "tiff"] as const;
export type SharpImageFormat = (typeof sharpImageFormats)[number];

export const imageResizeFits = [
  "cover",
  "contain",
  "fill",
  "inside",
  "outside",
] as const;
export type ImageResizeFit = (typeof imageResizeFits)[number];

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
  format: SharpImageFormat;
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

export type ImageTransformOperation =
  | "compress"
  | "convert"
  | "resize"
  | "crop"
  | "rotate";

export type ImageTransformResult = {
  provider: "sharp";
  operation: ImageTransformOperation;
  inputPath: string;
  outputPath: string;
  format: SharpImageFormat;
  width: number;
  height: number;
  sizeBytes: number;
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

export interface ImageCompressor {
  compress(request: CompressImageRequest): Promise<ImageTransformResult>;
}

export interface ImageConverter {
  convert(request: ConvertImageRequest): Promise<ImageTransformResult>;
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
