import { extname } from "node:path";

import type { FfmpegProvider } from "./providers/ffmpeg.ts";

import type {
  BackgroundRemovalProvider,
  CompressMediaRequest,
  CompressImageRequest,
  ConvertImageRequest,
  ConvertMediaRequest,
  CropMediaRequest,
  CropImageRequest,
  ImageBackgroundRemover,
  ImageCompressor,
  ImageConverter,
  ImageCropper,
  ImageInspector,
  HeicConverter,
  ImageResizer,
  ImageRotator,
  ImageTransformResult,
  InspectImageRequest,
  InspectImageResult,
  InspectMediaRequest,
  InspectMediaResult,
  MediaTransformResult,
  RemuxMediaRequest,
  RemoveImageBackgroundRequest,
  RemoveImageBackgroundResult,
  RembgDiagnostic,
  ResizeImageRequest,
  ResizeMediaRequest,
  RotateImageRequest,
  RotateMediaRequest,
  SplitMediaRequest,
  SplitMediaResult,
  ThumbnailMediaRequest,
  TrimMediaRequest,
} from "./types.ts";

type RembgCapabilities = ImageBackgroundRemover & {
  diagnose(): Promise<RembgDiagnostic>;
  isAvailable(): boolean;
};

type RemoveBgCapabilities = ImageBackgroundRemover & {
  config: { apiKey?: string };
};

type SharpImageCapabilities = ImageCompressor &
  ImageConverter &
  ImageResizer &
  ImageCropper &
  ImageRotator &
  ImageInspector;

type FfmpegCapabilities = Pick<
  FfmpegProvider,
  | "compress"
  | "config"
  | "convert"
  | "crop"
  | "diagnose"
  | "inspect"
  | "remux"
  | "resize"
  | "rotate"
  | "split"
  | "thumbnail"
  | "trim"
>;

export class MediaProcessorService {
  constructor(
    readonly sharp: SharpImageCapabilities,
    readonly libheif: HeicConverter,
    readonly rembg: RembgCapabilities,
    readonly removebg: RemoveBgCapabilities,
    readonly ffmpeg: FfmpegCapabilities,
    readonly defaultBackgroundRemovalProvider?: BackgroundRemovalProvider,
  ) {}

  compress(request: CompressImageRequest): Promise<ImageTransformResult> {
    return this.sharp.compress(request);
  }

  convert(request: ConvertImageRequest): Promise<ImageTransformResult> {
    const inputExtension = extname(request.inputPath).toLowerCase();

    if (inputExtension === ".heic" || request.format === "heic") {
      if (!isSupportedHeicConversion(inputExtension, request.format)) {
        throw new TypeError(
          "HEIC conversion supports only HEIC to JPEG/PNG and JPEG/PNG to HEIC",
        );
      }

      return this.libheif.convert(request);
    }

    return this.sharp.convert(request);
  }

  resize(request: ResizeImageRequest): Promise<ImageTransformResult> {
    return this.sharp.resize(request);
  }

  crop(request: CropImageRequest): Promise<ImageTransformResult> {
    return this.sharp.crop(request);
  }

  rotate(request: RotateImageRequest): Promise<ImageTransformResult> {
    return this.sharp.rotate(request);
  }

  inspect(request: InspectImageRequest): Promise<InspectImageResult> {
    return this.sharp.inspect(request);
  }

  compressMedia(request: CompressMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.compress(request);
  }

  convertMedia(request: ConvertMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.convert(request);
  }

  inspectMedia(request: InspectMediaRequest): Promise<InspectMediaResult> {
    return this.ffmpeg.inspect(request);
  }

  remuxMedia(request: RemuxMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.remux(request);
  }

  resizeMedia(request: ResizeMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.resize(request);
  }

  cropMedia(request: CropMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.crop(request);
  }

  rotateMedia(request: RotateMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.rotate(request);
  }

  thumbnailMedia(
    request: ThumbnailMediaRequest,
  ): Promise<MediaTransformResult> {
    return this.ffmpeg.thumbnail(request);
  }

  trimMedia(request: TrimMediaRequest): Promise<MediaTransformResult> {
    return this.ffmpeg.trim(request);
  }

  splitMedia(request: SplitMediaRequest): Promise<SplitMediaResult> {
    return this.ffmpeg.split(request);
  }

  async removeBackground(
    request: RemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult> {
    const provider = selectBackgroundRemovalProvider(
      request.provider,
      this.defaultBackgroundRemovalProvider,
      this.rembg.isAvailable(),
      Boolean(this.removebg.config.apiKey),
    );

    if (provider !== "rembg" && request.model !== undefined) {
      throw new TypeError("rembg model requires the rembg provider");
    }

    return this[provider].removeBackground(request);
  }
}

function isSupportedHeicConversion(
  inputExtension: string,
  outputFormat: ConvertImageRequest["format"],
): boolean {
  if (inputExtension === ".heic") {
    return outputFormat === "jpeg" || outputFormat === "png";
  }

  return (
    outputFormat === "heic" &&
    [".jpg", ".jpeg", ".png"].includes(inputExtension)
  );
}

export function selectBackgroundRemovalProvider(
  requested: BackgroundRemovalProvider | undefined,
  defaultProvider: BackgroundRemovalProvider | undefined,
  rembgUsable: boolean,
  removeBgUsable: boolean,
): BackgroundRemovalProvider {
  const usable = {
    rembg: rembgUsable,
    removebg: removeBgUsable,
  } satisfies Record<BackgroundRemovalProvider, boolean>;
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!usable[selected]) {
      throw new Error(`background removal provider is not usable: ${selected}`);
    }

    return selected;
  }

  const usableProviders = Object.entries(usable)
    .filter(([, isUsable]) => isUsable)
    .map(([provider]) => provider as BackgroundRemovalProvider);

  if (usableProviders.length === 1) {
    return usableProviders[0]!;
  }

  if (usableProviders.length === 0) {
    throw new Error("no background removal providers are usable");
  }

  throw new Error(
    "multiple background removal providers are usable; set BLIP_BACKGROUND_REMOVAL_PROVIDER or select one explicitly",
  );
}
