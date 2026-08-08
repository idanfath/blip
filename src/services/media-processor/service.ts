import type {
  BackgroundRemovalProvider,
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

export class MediaProcessorService {
  constructor(
    readonly sharp: SharpImageCapabilities,
    readonly rembg: RembgCapabilities,
    readonly removebg: RemoveBgCapabilities,
    readonly defaultBackgroundRemovalProvider?: BackgroundRemovalProvider,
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
