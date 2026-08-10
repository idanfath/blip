import { stat } from "node:fs/promises";
import { basename, resolve } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import {
  imageAspectRatios,
  maxImageInputs,
  vertexImageModels,
  type GenerateImageRequest,
  type GenerateImageResult,
  type ImageAspectRatio,
  type ImageGenerationInput,
  type VertexImageModel,
} from "@src/services/image/index.ts";
import {
  backgroundRemovalProviders,
  imageConvertFormats,
  imageResizeFits,
  rembgModels,
  type BackgroundRemovalProvider,
  type ImageConvertFormat,
  type ImageResizeFit,
  type InspectImageResult,
  type RembgModel,
} from "@src/services/media-processor/index.ts";

import { CliUsageError } from "../errors.ts";

type ParsedImageDestination = {
  outputPath?: string;
  overwrite: boolean;
  replace: boolean;
};

export type ParsedGenerateImageCommand = {
  operation: "generate";
  prompt: string;
  model?: VertexImageModel;
  aspectRatio?: ImageAspectRatio;
  imagePaths: string[];
  outputPath?: string;
  overwrite: boolean;
  json: boolean;
};

export type ParsedCompressImageCommand = ParsedImageDestination & {
  operation: "compress";
  inputPath: string;
  quality?: number;
};

export type ParsedConvertImageCommand = ParsedImageDestination & {
  operation: "convert";
  inputPath: string;
  format: ImageConvertFormat;
  quality?: number;
};

export type ParsedResizeImageCommand = ParsedImageDestination & {
  operation: "resize";
  inputPath: string;
  width?: number;
  height?: number;
  fit?: ImageResizeFit;
};

export type ParsedCropImageCommand = ParsedImageDestination & {
  operation: "crop";
  inputPath: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ParsedRotateImageCommand = ParsedImageDestination & {
  operation: "rotate";
  inputPath: string;
  degrees: number;
};

export type ParsedRmbgImageCommand = ParsedImageDestination & {
  operation: "rmbg";
  inputPath: string;
  provider?: BackgroundRemovalProvider;
  model?: RembgModel;
};

export type ParsedInspectImageCommand = {
  operation: "inspect";
  inputPath: string;
  json: boolean;
};

export type ParsedImageCommand =
  | ParsedGenerateImageCommand
  | ParsedCompressImageCommand
  | ParsedConvertImageCommand
  | ParsedResizeImageCommand
  | ParsedCropImageCommand
  | ParsedRotateImageCommand
  | ParsedRmbgImageCommand
  | ParsedInspectImageCommand;

export async function runImage(args: readonly string[]): Promise<number> {
  const parsed = parseImageCommand(args);

  if (parsed.operation === "generate") {
    return runGenerateImage(parsed);
  }

  const mediaProcessor = createBlip().mediaProcessor;

  if (parsed.operation === "inspect") {
    const result = await mediaProcessor.inspect({
      inputPath: parsed.inputPath,
    });
    process.stdout.write(
      parsed.json
        ? formatImageInspectionJson(result)
        : formatImageInspection(result),
    );
    return 0;
  }

  const destination = {
    outputPath: parsed.outputPath,
    overwrite: parsed.overwrite,
    replace: parsed.replace,
  };
  let outputPath: string;

  switch (parsed.operation) {
    case "compress":
      outputPath = (
        await mediaProcessor.compress({
          ...destination,
          inputPath: parsed.inputPath,
          quality: parsed.quality,
        })
      ).outputPath;
      break;
    case "convert":
      outputPath = (
        await mediaProcessor.convert({
          ...destination,
          inputPath: parsed.inputPath,
          format: parsed.format,
          quality: parsed.quality,
        })
      ).outputPath;
      break;
    case "resize":
      outputPath = (
        await mediaProcessor.resize({
          ...destination,
          inputPath: parsed.inputPath,
          width: parsed.width,
          height: parsed.height,
          fit: parsed.fit,
        })
      ).outputPath;
      break;
    case "crop":
      outputPath = (
        await mediaProcessor.crop({
          ...destination,
          inputPath: parsed.inputPath,
          left: parsed.left,
          top: parsed.top,
          width: parsed.width,
          height: parsed.height,
        })
      ).outputPath;
      break;
    case "rotate":
      outputPath = (
        await mediaProcessor.rotate({
          ...destination,
          inputPath: parsed.inputPath,
          degrees: parsed.degrees,
        })
      ).outputPath;
      break;
    case "rmbg":
      outputPath = (
        await mediaProcessor.removeBackground({
          ...destination,
          inputPath: parsed.inputPath,
          provider: parsed.provider,
          model: parsed.model,
        })
      ).outputPath;
      break;
  }

  process.stdout.write(`${outputPath}\n`);
  return 0;
}

export function parseImageCommand(args: readonly string[]): ParsedImageCommand {
  const operation = args[0];

  if (!operation) {
    throw new CliUsageError(
      "image operation is required: generate, compress, convert, resize, crop, rotate, rmbg, inspect",
    );
  }

  const operationArgs = args.slice(1);

  switch (operation) {
    case "generate":
      return parseGenerateImageCommand(operationArgs);
    case "compress":
      return parseCompressImageCommand(operationArgs);
    case "convert":
      return parseConvertImageCommand(operationArgs);
    case "resize":
      return parseResizeImageCommand(operationArgs);
    case "crop":
      return parseCropImageCommand(operationArgs);
    case "rotate":
      return parseRotateImageCommand(operationArgs);
    case "rmbg":
      return parseRmbgImageCommand(operationArgs);
    case "inspect":
      return parseInspectImageCommand(operationArgs);
    default:
      throw new CliUsageError(`unknown image operation: ${operation}`);
  }
}

export function formatImageGenerationJson(result: GenerateImageResult): string {
  return `${JSON.stringify(
    {
      provider: result.provider,
      model: result.model,
      prompt: result.prompt,
      ...(result.aspectRatio ? { aspectRatio: result.aspectRatio } : {}),
      inputImageCount: result.inputImageCount,
      contentType: result.contentType,
      outputPath: result.outputPath,
      durationMs: result.durationMs,
    },
    null,
    2,
  )}\n`;
}

export function formatImageInspectionJson(result: InspectImageResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

export function formatImageInspection(result: InspectImageResult): string {
  const dimensions =
    result.width !== undefined && result.height !== undefined
      ? `${result.width} x ${result.height}`
      : "unknown";
  const lines = [
    `Format: ${result.format}`,
    `Dimensions: ${dimensions}`,
    `Size: ${formatByteSize(result.sizeBytes)}`,
  ];

  if (result.channels !== undefined) {
    lines.push(`Channels: ${result.channels}`);
  }

  if (result.colorSpace) {
    lines.push(`Color space: ${result.colorSpace}`);
  }

  if (result.hasAlpha !== undefined) {
    lines.push(`Alpha: ${result.hasAlpha ? "yes" : "no"}`);
  }

  if (result.pages !== undefined) {
    lines.push(`Pages: ${result.pages}`);
  }

  return `${lines.join("\n")}\n`;
}

export function createDefaultImageOutputPath(
  outputDir: string,
  now: number = Date.now(),
): string {
  return resolve(outputDir, `image-${now}.png`);
}

async function runGenerateImage(
  parsed: ParsedGenerateImageCommand,
): Promise<number> {
  const config = createAppConfig();
  const outputPath =
    parsed.outputPath ?? createDefaultImageOutputPath(config.image.outputDir);
  const images = await readImageInputs(parsed.imagePaths);
  const request: GenerateImageRequest = {
    prompt: parsed.prompt,
    model: parsed.model,
    aspectRatio: parsed.aspectRatio,
    images,
    outputPath,
    overwrite: parsed.overwrite,
  };
  const result = await createBlip(config).image.generate(request);

  if (!result.outputPath) {
    throw new Error("image command did not produce an output file");
  }

  process.stdout.write(
    parsed.json ? formatImageGenerationJson(result) : `${result.outputPath}\n`,
  );
  return 0;
}

function parseGenerateImageCommand(
  args: readonly string[],
): ParsedGenerateImageCommand {
  const prompt = readRequiredPositional(args, 0, "image generation prompt");
  let model: VertexImageModel | undefined;
  let aspectRatio: ImageAspectRatio | undefined;
  const imagePaths: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--model") {
      model = readModel(readOptionValue(args, ++index, option));
    } else if (option === "--aspect") {
      aspectRatio = readAspectRatio(readOptionValue(args, ++index, option));
    } else if (option === "--image") {
      imagePaths.push(readOptionValue(args, ++index, option));
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--json") {
      json = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (imagePaths.length > maxImageInputs) {
    throw new CliUsageError(
      `--image may be repeated at most ${maxImageInputs} times`,
    );
  }

  if (imagePaths.length > 0 && aspectRatio !== undefined) {
    throw new CliUsageError("--aspect cannot be combined with --image");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return {
    operation: "generate",
    prompt,
    model,
    aspectRatio,
    imagePaths,
    outputPath,
    overwrite,
    json,
  };
}

function parseCompressImageCommand(
  args: readonly string[],
): ParsedCompressImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let quality: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--quality") {
      quality = readQuality(readOptionValue(args, ++index, option));
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  validateImageDestination(outputPath, overwrite, replace);
  return {
    operation: "compress",
    inputPath,
    quality,
    outputPath,
    overwrite,
    replace,
  };
}

function parseConvertImageCommand(
  args: readonly string[],
): ParsedConvertImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let format: ImageConvertFormat | undefined;
  let quality: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--to") {
      format = readImageFormat(readOptionValue(args, ++index, option));
    } else if (option === "--quality") {
      quality = readQuality(readOptionValue(args, ++index, option));
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (!format) {
    throw new CliUsageError("image convert requires --to");
  }

  validateImageDestination(outputPath, overwrite, replace);
  return {
    operation: "convert",
    inputPath,
    format,
    quality,
    outputPath,
    overwrite,
    replace,
  };
}

function parseResizeImageCommand(
  args: readonly string[],
): ParsedResizeImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let width: number | undefined;
  let height: number | undefined;
  let fit: ImageResizeFit | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--width") {
      width = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--height") {
      height = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--fit") {
      fit = readResizeFit(readOptionValue(args, ++index, option));
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (width === undefined && height === undefined) {
    throw new CliUsageError("image resize requires --width or --height");
  }

  validateImageDestination(outputPath, overwrite, replace);
  return {
    operation: "resize",
    inputPath,
    width,
    height,
    fit,
    outputPath,
    overwrite,
    replace,
  };
}

function parseCropImageCommand(
  args: readonly string[],
): ParsedCropImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let left: number | undefined;
  let top: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--left") {
      left = readNonNegativeInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--top") {
      top = readNonNegativeInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--width") {
      width = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--height") {
      height = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (
    left === undefined ||
    top === undefined ||
    width === undefined ||
    height === undefined
  ) {
    throw new CliUsageError(
      "image crop requires --left, --top, --width, and --height",
    );
  }

  validateImageDestination(outputPath, overwrite, replace);
  return {
    operation: "crop",
    inputPath,
    left,
    top,
    width,
    height,
    outputPath,
    overwrite,
    replace,
  };
}

function parseRotateImageCommand(
  args: readonly string[],
): ParsedRotateImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let degrees: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--degrees") {
      degrees = readFiniteNumber(
        readOptionValue(args, ++index, option),
        option,
      );
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (degrees === undefined) {
    throw new CliUsageError("image rotate requires --degrees");
  }

  validateImageDestination(outputPath, overwrite, replace);
  return {
    operation: "rotate",
    inputPath,
    degrees,
    outputPath,
    overwrite,
    replace,
  };
}

function parseRmbgImageCommand(
  args: readonly string[],
): ParsedRmbgImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let model: RembgModel | undefined;
  let provider: BackgroundRemovalProvider | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--model") {
      model = readRembgModel(readOptionValue(args, ++index, option));
    } else if (option === "--provider") {
      provider = readBackgroundRemovalProvider(
        readOptionValue(args, ++index, option),
      );
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  validateImageDestination(outputPath, overwrite, replace);

  if (provider === "removebg" && model !== undefined) {
    throw new CliUsageError("--model requires --provider rembg");
  }

  return {
    operation: "rmbg",
    inputPath,
    provider,
    model,
    outputPath,
    overwrite,
    replace,
  };
}

function parseInspectImageCommand(
  args: readonly string[],
): ParsedInspectImageCommand {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--json") {
      json = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  return { operation: "inspect", inputPath, json };
}

async function readImageInputs(
  paths: readonly string[],
): Promise<ImageGenerationInput[]> {
  return Promise.all(
    paths.map(async (path) => {
      let metadata;

      try {
        metadata = await stat(path);
      } catch {
        throw new Error(`image input file was not found: ${path}`);
      }

      if (!metadata.isFile()) {
        throw new Error(`image input must be a regular file: ${path}`);
      }

      return {
        content: Bun.file(path),
        fileName: basename(path),
      };
    }),
  );
}

function validateImageDestination(
  outputPath: string | undefined,
  overwrite: boolean,
  replace: boolean,
): void {
  if (outputPath !== undefined && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }
}

function readModel(value: string): VertexImageModel {
  if (!(vertexImageModels as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown Vertex image model: ${value}`);
  }

  return value as VertexImageModel;
}

function readAspectRatio(value: string): ImageAspectRatio {
  if (!(imageAspectRatios as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--aspect must be one of: ${imageAspectRatios.join(", ")}`,
    );
  }

  return value as ImageAspectRatio;
}

function readImageFormat(value: string): ImageConvertFormat {
  const normalized =
    value.toLowerCase() === "jpg" ? "jpeg" : value.toLowerCase();

  if (!(imageConvertFormats as readonly string[]).includes(normalized)) {
    throw new CliUsageError(
      `--to must be one of: jpg, ${imageConvertFormats.join(", ")}`,
    );
  }

  return normalized as ImageConvertFormat;
}

function readRembgModel(value: string): RembgModel {
  if (!(rembgModels as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--model must be one of: ${rembgModels.join(", ")}`,
    );
  }

  return value as RembgModel;
}

function readBackgroundRemovalProvider(
  value: string,
): BackgroundRemovalProvider {
  if (!(backgroundRemovalProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--provider must be one of: ${backgroundRemovalProviders.join(", ")}`,
    );
  }

  return value as BackgroundRemovalProvider;
}

function readResizeFit(value: string): ImageResizeFit {
  if (!(imageResizeFits as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--fit must be one of: ${imageResizeFits.join(", ")}`,
    );
  }

  return value as ImageResizeFit;
}

function readQuality(value: string): number {
  const quality = readInteger(value, "--quality");

  if (quality < 1 || quality > 100) {
    throw new CliUsageError("--quality must be an integer from 1 to 100");
  }

  return quality;
}

function readPositiveInteger(value: string, option: string): number {
  const parsed = readInteger(value, option);

  if (parsed <= 0) {
    throw new CliUsageError(`${option} must be a positive integer`);
  }

  return parsed;
}

function readNonNegativeInteger(value: string, option: string): number {
  const parsed = readInteger(value, option);

  if (parsed < 0) {
    throw new CliUsageError(`${option} must be a non-negative integer`);
  }

  return parsed;
}

function readInteger(value: string, option: string): number {
  if (!/^-?\d+$/.test(value)) {
    throw new CliUsageError(`${option} must be an integer`);
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed)) {
    throw new CliUsageError(`${option} must be a safe integer`);
  }

  return parsed;
}

function readFiniteNumber(value: string, option: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    throw new CliUsageError(`${option} must be a finite number`);
  }

  return parsed;
}

function readRequiredPositional(
  args: readonly string[],
  index: number,
  label: string,
): string {
  const value = args[index];

  if (!value || value.startsWith("--")) {
    throw new CliUsageError(`${label} is required`);
  }

  return value;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kib = bytes / 1024;

  if (kib < 1024) {
    return `${kib.toFixed(1)} KiB`;
  }

  return `${(kib / 1024).toFixed(1)} MiB`;
}
