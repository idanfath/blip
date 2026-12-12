import {
  imageAspectRatios,
  maxImageInputs,
  vertexImageModels,
  type ImageAspectRatio,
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
  type RembgModel,
} from "@src/services/media-processor/index.ts";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";

import {
  parseInspection,
  readChoice,
  validateDestination,
  type ParsedDestination,
} from "./media-options.ts";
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

export type ParsedCompressImageCommand = ParsedDestination & {
  operation: "compress";
  inputPath: string;
  quality?: number;
};

export type ParsedConvertImageCommand = ParsedDestination & {
  operation: "convert";
  inputPath: string;
  format: ImageConvertFormat;
  quality?: number;
};

export type ParsedResizeImageCommand = ParsedDestination & {
  operation: "resize";
  inputPath: string;
  width?: number;
  height?: number;
  fit?: ImageResizeFit;
};

export type ParsedCropImageCommand = ParsedDestination & {
  operation: "crop";
  inputPath: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ParsedRotateImageCommand = ParsedDestination & {
  operation: "rotate";
  inputPath: string;
  degrees: number;
};

export type ParsedRmbgImageCommand = ParsedDestination & {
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
      return parseInspection(
        readRequiredPositional(operationArgs, 0, "image input path"),
        operationArgs,
      );
    default:
      throw new CliUsageError(`unknown image operation: ${operation}`);
  }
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
      aspectRatio = readChoice(
        readOptionValue(args, ++index, option),
        option,
        imageAspectRatios,
      );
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

  validateDestination({ outputPath, overwrite, replace: false });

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

function parseTransform(
  args: readonly string[],
  options: Record<string, (value: string) => void>,
) {
  const inputPath = readRequiredPositional(args, 0, "image input path");
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      replace = true;
    } else {
      const read = option && Object.hasOwn(options, option) && options[option];
      if (!read) throw new CliUsageError(`unknown option: ${option}`);
      read(readOptionValue(args, ++index, option));
    }
  }
  return { inputPath, outputPath, overwrite, replace };
}

function parseCompressImageCommand(
  args: readonly string[],
): ParsedCompressImageCommand {
  let quality: number | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--quality": (value) => {
      quality = readQuality(value);
    },
  });
  validateDestination(destination);
  return {
    operation: "compress",
    inputPath,
    quality,
    ...destination,
  };
}

function parseConvertImageCommand(
  args: readonly string[],
): ParsedConvertImageCommand {
  let format: ImageConvertFormat | undefined;
  let quality: number | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--to": (value) => {
      format = readImageFormat(value);
    },
    "--quality": (value) => {
      quality = readQuality(value);
    },
  });
  if (!format) {
    throw new CliUsageError("image convert requires --to");
  }

  validateDestination(destination);
  return {
    operation: "convert",
    inputPath,
    format,
    quality,
    ...destination,
  };
}

function parseResizeImageCommand(
  args: readonly string[],
): ParsedResizeImageCommand {
  let width: number | undefined;
  let height: number | undefined;
  let fit: ImageResizeFit | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--width": (value) => {
      width = readPositiveInteger(value, "--width");
    },
    "--height": (value) => {
      height = readPositiveInteger(value, "--height");
    },
    "--fit": (value) => {
      fit = readChoice(value, "--fit", imageResizeFits);
    },
  });
  if (width === undefined && height === undefined) {
    throw new CliUsageError("image resize requires --width or --height");
  }

  validateDestination(destination);
  return {
    operation: "resize",
    inputPath,
    width,
    height,
    fit,
    ...destination,
  };
}

function parseCropImageCommand(
  args: readonly string[],
): ParsedCropImageCommand {
  let left: number | undefined;
  let top: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--left": (value) => {
      left = readNonNegativeInteger(value, "--left");
    },
    "--top": (value) => {
      top = readNonNegativeInteger(value, "--top");
    },
    "--width": (value) => {
      width = readPositiveInteger(value, "--width");
    },
    "--height": (value) => {
      height = readPositiveInteger(value, "--height");
    },
  });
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

  validateDestination(destination);
  return {
    operation: "crop",
    inputPath,
    left,
    top,
    width,
    height,
    ...destination,
  };
}

function parseRotateImageCommand(
  args: readonly string[],
): ParsedRotateImageCommand {
  let degrees: number | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--degrees": (value) => {
      degrees = readFiniteNumber(value, "--degrees");
    },
  });
  if (degrees === undefined) {
    throw new CliUsageError("image rotate requires --degrees");
  }

  validateDestination(destination);
  return {
    operation: "rotate",
    inputPath,
    degrees,
    ...destination,
  };
}

function parseRmbgImageCommand(
  args: readonly string[],
): ParsedRmbgImageCommand {
  let model: RembgModel | undefined;
  let provider: BackgroundRemovalProvider | undefined;
  const { inputPath, ...destination } = parseTransform(args, {
    "--model": (value) => {
      model = readChoice(value, "--model", rembgModels);
    },
    "--provider": (value) => {
      provider = readChoice(value, "--provider", backgroundRemovalProviders);
    },
  });
  validateDestination(destination);

  if (provider === "removebg" && model !== undefined) {
    throw new CliUsageError("--model requires --provider rembg");
  }

  return {
    operation: "rmbg",
    inputPath,
    provider,
    model,
    ...destination,
  };
}

function readModel(value: string): VertexImageModel {
  if (!(vertexImageModels as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown Vertex image model: ${value}`);
  }

  return value as VertexImageModel;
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
