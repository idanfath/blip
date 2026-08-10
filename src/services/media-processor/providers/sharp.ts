import { randomUUID } from "node:crypto";
import { rename, rm, stat } from "node:fs/promises";
import { basename, dirname, extname, join, parse, resolve } from "node:path";
import type { Sharp } from "sharp";

import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";

import type {
  CompressImageRequest,
  ConvertImageRequest,
  CropImageRequest,
  ImageCompressor,
  ImageConverter,
  ImageCropper,
  ImageInspector,
  ImageResizer,
  ImageRotator,
  ImageTransformOperation,
  ImageTransformResult,
  InspectImageRequest,
  InspectImageResult,
  ResizeImageRequest,
  RotateImageRequest,
  SharpImageFormat,
} from "../types.ts";
import { imageResizeFits, sharpImageFormats } from "../types.ts";

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

type TransformDestination = {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
};

type WriteTransformOptions = TransformDestination & {
  inputPath: string;
  operation: ImageTransformOperation;
  suffix: string;
  format: SharpImageFormat;
};

export class SharpProvider
  implements
    ImageCompressor,
    ImageConverter,
    ImageResizer,
    ImageCropper,
    ImageRotator,
    ImageInspector
{
  constructor(private readonly outputWriter: OutputWriter = writeOutputFile) {}

  async compress(request: CompressImageRequest): Promise<ImageTransformResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    const format = await readInputFormat(inputPath, sharp);
    const quality = validateQuality(request.quality);
    let pipeline = sharp(inputPath).autoOrient();

    pipeline = applyCompression(pipeline, format, quality);

    return this.writeTransform(pipeline, {
      ...request,
      inputPath,
      operation: "compress",
      suffix: "compressed",
      format,
    });
  }

  async convert(request: ConvertImageRequest): Promise<ImageTransformResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    await readInputFormat(inputPath, sharp);
    const format = validateFormat(request.format);
    const quality = validateQuality(request.quality);
    const pipeline = applyOutputFormat(
      sharp(inputPath).autoOrient(),
      format,
      quality,
    );

    return this.writeTransform(pipeline, {
      ...request,
      inputPath,
      operation: "convert",
      suffix: "converted",
      format,
    });
  }

  async resize(request: ResizeImageRequest): Promise<ImageTransformResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    const format = await readInputFormat(inputPath, sharp);
    const width = validateOptionalPositiveInteger(
      request.width,
      "image resize width",
    );
    const height = validateOptionalPositiveInteger(
      request.height,
      "image resize height",
    );

    if (width === undefined && height === undefined) {
      throw new TypeError("image resize requires width or height");
    }

    const fit = request.fit ?? "cover";

    if (!(imageResizeFits as readonly string[]).includes(fit)) {
      throw new TypeError(
        `image resize fit must be one of: ${imageResizeFits.join(", ")}`,
      );
    }

    const pipeline = sharp(inputPath)
      .autoOrient()
      .resize({ width, height, fit });

    return this.writeTransform(pipeline, {
      ...request,
      inputPath,
      operation: "resize",
      suffix: "resized",
      format,
    });
  }

  async crop(request: CropImageRequest): Promise<ImageTransformResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    const format = await readInputFormat(inputPath, sharp);
    const left = validateNonNegativeInteger(request.left, "image crop left");
    const top = validateNonNegativeInteger(request.top, "image crop top");
    const width = validatePositiveInteger(request.width, "image crop width");
    const height = validatePositiveInteger(request.height, "image crop height");
    const pipeline = sharp(inputPath)
      .autoOrient()
      .extract({ left, top, width, height });

    return this.writeTransform(pipeline, {
      ...request,
      inputPath,
      operation: "crop",
      suffix: "cropped",
      format,
    });
  }

  async rotate(request: RotateImageRequest): Promise<ImageTransformResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    const format = await readInputFormat(inputPath, sharp);
    const degrees = validateDegrees(request.degrees);
    const pipeline = sharp(inputPath).autoOrient().rotate(degrees);

    return this.writeTransform(pipeline, {
      ...request,
      inputPath,
      operation: "rotate",
      suffix: "rotated",
      format,
    });
  }

  async inspect(request: InspectImageRequest): Promise<InspectImageResult> {
    const sharp = await loadSharp();
    const inputPath = await validateInputPath(request.inputPath);
    const [metadata, file] = await Promise.all([
      sharp(inputPath).metadata(),
      stat(inputPath),
    ]);
    const oriented = metadata.autoOrient;

    if (!metadata.format) {
      throw new Error("Sharp could not determine the image format");
    }

    return {
      provider: "sharp",
      inputPath,
      format: metadata.format,
      ...(metadata.mediaType ? { mediaType: metadata.mediaType } : {}),
      ...((oriented?.width ?? metadata.width)
        ? { width: oriented?.width ?? metadata.width }
        : {}),
      ...((oriented?.height ?? metadata.height)
        ? { height: oriented?.height ?? metadata.height }
        : {}),
      ...(metadata.channels ? { channels: metadata.channels } : {}),
      ...(metadata.space ? { colorSpace: metadata.space } : {}),
      ...(metadata.density ? { density: metadata.density } : {}),
      ...(metadata.pages ? { pages: metadata.pages } : {}),
      ...(metadata.orientation ? { orientation: metadata.orientation } : {}),
      ...(metadata.hasAlpha !== undefined
        ? { hasAlpha: metadata.hasAlpha }
        : {}),
      sizeBytes: file.size,
    };
  }

  private async writeTransform(
    pipeline: Sharp,
    options: WriteTransformOptions,
  ): Promise<ImageTransformResult> {
    validateDestination(options);
    const destination = resolveTransformDestination(options);
    validateOutputExtension(destination.outputPath, options.format);
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

    try {
      if (destination.replaceSamePath) {
        await replaceFileAtomically(options.inputPath, data, this.outputWriter);
      } else {
        await this.outputWriter(destination.outputPath, data, {
          overwrite: options.overwrite === true,
        });

        if (destination.removeSourceAfterWrite) {
          await rm(options.inputPath);
        }
      }
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(
          `image output file already exists: ${destination.outputPath}`,
        );
      }

      throw error;
    }

    return {
      provider: "sharp",
      operation: options.operation,
      inputPath: options.inputPath,
      outputPath: destination.outputPath,
      format: options.format,
      width: info.width,
      height: info.height,
      sizeBytes: data.byteLength,
    };
  }
}

function applyCompression(
  pipeline: Sharp,
  format: SharpImageFormat,
  quality: number | undefined,
): Sharp {
  if (quality !== undefined) {
    return applyOutputFormat(pipeline, format, quality);
  }

  switch (format) {
    case "jpeg":
      return pipeline.jpeg({ quality: 80 });
    case "png":
      return pipeline.png({ compressionLevel: 9 });
    case "webp":
      return pipeline.webp({ quality: 80 });
    case "avif":
      return pipeline.avif({ quality: 50 });
    case "tiff":
      return pipeline.tiff({ quality: 80 });
  }
}

function applyOutputFormat(
  pipeline: Sharp,
  format: SharpImageFormat,
  quality: number | undefined,
): Sharp {
  const options = quality === undefined ? undefined : { quality };

  switch (format) {
    case "jpeg":
      return pipeline.jpeg(options);
    case "png":
      return pipeline.png(options);
    case "webp":
      return pipeline.webp(options);
    case "avif":
      return pipeline.avif(options);
    case "tiff":
      return pipeline.tiff(options);
  }
}

async function validateInputPath(value: string): Promise<string> {
  const inputPath = resolve(value.trim());

  if (!value.trim()) {
    throw new TypeError("image input path must not be empty");
  }

  let metadata;

  try {
    metadata = await stat(inputPath);
  } catch {
    throw new Error(`image input file was not found: ${inputPath}`);
  }

  if (!metadata.isFile()) {
    throw new Error(`image input must be a regular file: ${inputPath}`);
  }

  return inputPath;
}

type SharpFactory = typeof import("sharp")["default"];

let sharpFactory: Promise<SharpFactory> | undefined;

function loadSharp(): Promise<SharpFactory> {
  sharpFactory ??= import("sharp").then((module) => module.default);
  return sharpFactory;
}

async function readInputFormat(
  inputPath: string,
  sharp: SharpFactory,
): Promise<SharpImageFormat> {
  const metadata = await sharp(inputPath).metadata();

  if (!metadata.format) {
    throw new Error("Sharp could not determine the image format");
  }

  return validateFormat(metadata.format);
}

function validateFormat(value: string): SharpImageFormat {
  if (!(sharpImageFormats as readonly string[]).includes(value)) {
    throw new TypeError(
      `image format must be one of: ${sharpImageFormats.join(", ")}`,
    );
  }

  return value as SharpImageFormat;
}

function validateQuality(value: number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new TypeError("image quality must be an integer from 1 to 100");
  }

  return value;
}

function validateOptionalPositiveInteger(
  value: number | undefined,
  label: string,
): number | undefined {
  return value === undefined
    ? undefined
    : validatePositiveInteger(value, label);
}

function validatePositiveInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive integer`);
  }

  return value;
}

function validateNonNegativeInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer`);
  }

  return value;
}

function validateDegrees(value: number): number {
  if (!Number.isFinite(value)) {
    throw new TypeError("image rotation degrees must be a finite number");
  }

  return value;
}

function validateDestination(options: TransformDestination): void {
  if (options.outputPath !== undefined && options.replace === true) {
    throw new TypeError("image output path cannot be combined with replace");
  }

  if (options.overwrite === true && options.outputPath === undefined) {
    throw new TypeError("image overwrite requires an explicit output path");
  }
}

function resolveTransformDestination(options: WriteTransformOptions): {
  outputPath: string;
  replaceSamePath: boolean;
  removeSourceAfterWrite: boolean;
} {
  if (options.outputPath !== undefined) {
    const outputPath = resolve(options.outputPath.trim());

    if (!options.outputPath.trim()) {
      throw new TypeError("image output path must not be empty");
    }

    if (outputPath === options.inputPath) {
      throw new TypeError("use replace to replace the input image");
    }

    return {
      outputPath,
      replaceSamePath: false,
      removeSourceAfterWrite: false,
    };
  }

  if (options.replace === true) {
    if (
      options.operation === "convert" &&
      formatForExtension(extname(options.inputPath)) !== options.format
    ) {
      return {
        outputPath: createConvertedOutputPath(
          options.inputPath,
          options.format,
        ),
        replaceSamePath: false,
        removeSourceAfterWrite: true,
      };
    }

    return {
      outputPath: options.inputPath,
      replaceSamePath: true,
      removeSourceAfterWrite: false,
    };
  }

  return {
    outputPath:
      options.operation === "convert"
        ? createConvertedOutputPath(options.inputPath, options.format)
        : createDerivedOutputPath(options.inputPath, options.suffix),
    replaceSamePath: false,
    removeSourceAfterWrite: false,
  };
}

function createDerivedOutputPath(inputPath: string, suffix: string): string {
  const parts = parse(inputPath);
  return join(parts.dir, `${parts.name}-${suffix}${parts.ext}`);
}

function createConvertedOutputPath(
  inputPath: string,
  format: SharpImageFormat,
): string {
  const parts = parse(inputPath);
  const extension = extensionForFormat(format);

  if (formatForExtension(parts.ext) === format) {
    return join(parts.dir, `${parts.name}-converted${extension}`);
  }

  return join(parts.dir, `${parts.name}${extension}`);
}

function validateOutputExtension(
  outputPath: string,
  format: SharpImageFormat,
): void {
  if (formatForExtension(extname(outputPath)) !== format) {
    throw new TypeError(
      `image output extension must match ${format}: ${extensionForFormat(format)}`,
    );
  }
}

function formatForExtension(extension: string): SharpImageFormat | undefined {
  switch (extension.toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "jpeg";
    case ".png":
      return "png";
    case ".webp":
      return "webp";
    case ".avif":
      return "avif";
    case ".tif":
    case ".tiff":
      return "tiff";
    default:
      return undefined;
  }
}

function extensionForFormat(format: SharpImageFormat): string {
  return format === "jpeg"
    ? ".jpg"
    : format === "tiff"
      ? ".tiff"
      : `.${format}`;
}

async function replaceFileAtomically(
  inputPath: string,
  data: Uint8Array,
  outputWriter: OutputWriter,
): Promise<void> {
  const temporaryPath = join(
    dirname(inputPath),
    `.${basename(inputPath)}.${randomUUID()}.blip-tmp`,
  );

  try {
    await outputWriter(temporaryPath, data);
    await rename(temporaryPath, inputPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
