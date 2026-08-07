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

import { CliUsageError } from "../errors.ts";

export type ParsedGenerateCommand = {
  operation: "image";
  prompt: string;
  model?: VertexImageModel;
  aspectRatio?: ImageAspectRatio;
  imagePaths: string[];
  outputPath?: string;
  overwrite: boolean;
  json: boolean;
};

export async function runGenerate(args: readonly string[]): Promise<number> {
  const parsed = parseGenerateCommand(args);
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

export function parseGenerateCommand(
  args: readonly string[],
): ParsedGenerateCommand {
  const operation = args[0];

  if (!operation) {
    throw new CliUsageError("generation type is required: image");
  }

  if (operation !== "image") {
    throw new CliUsageError(`unknown generation type: ${operation}`);
  }

  const prompt = args[1];

  if (!prompt || prompt.startsWith("--")) {
    throw new CliUsageError("image generation prompt is required");
  }

  let model: VertexImageModel | undefined;
  let aspectRatio: ImageAspectRatio | undefined;
  const imagePaths: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 2; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--model") {
      model = readModel(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--aspect") {
      aspectRatio = readAspectRatio(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--image") {
      imagePaths.push(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (imagePaths.length > maxImageInputs) {
    throw new CliUsageError(`--image may be repeated at most ${maxImageInputs} times`);
  }

  if (imagePaths.length > 0 && aspectRatio !== undefined) {
    throw new CliUsageError("--aspect cannot be combined with --image");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return {
    operation,
    prompt,
    model,
    aspectRatio,
    imagePaths,
    outputPath,
    overwrite,
    json,
  };
}

export function formatImageGenerationJson(
  result: GenerateImageResult,
): string {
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

export function createDefaultImageOutputPath(
  outputDir: string,
  now: number = Date.now(),
): string {
  return resolve(outputDir, `image-${now}.png`);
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

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
