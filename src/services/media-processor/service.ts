import type {
  CompressImageRequest,
  ConvertImageRequest,
  CropImageRequest,
  ImageBackgroundRemover,
  ImageCompressor,
  ImageConverter,
  ImageCropper,
  ImageInspector,
  ImageResizer,
  ImageRotator,
  ImageTransformResult,
  InspectImageRequest,
  InspectImageResult,
  RemoveImageBackgroundRequest,
  RemoveImageBackgroundResult,
  RembgDiagnostic,
  ResizeImageRequest,
  RotateImageRequest,
} from "./types.ts";

type RembgCapabilities = ImageBackgroundRemover & {
  diagnose(): Promise<RembgDiagnostic>;
};

type SharpImageCapabilities = ImageCompressor &
  ImageConverter &
  ImageResizer &
  ImageCropper &
  ImageRotator &
  ImageInspector;

export class MediaProcessorService {
  constructor(
    readonly sharp: SharpImageCapabilities,
    readonly rembg: RembgCapabilities,
  ) {}

  compress(request: CompressImageRequest): Promise<ImageTransformResult> {
    return this.sharp.compress(request);
  }

  convert(request: ConvertImageRequest): Promise<ImageTransformResult> {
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

  removeBackground(
    request: RemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult> {
    return this.rembg.removeBackground(request);
  }
}
