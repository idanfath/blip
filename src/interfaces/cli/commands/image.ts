import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, resolve } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import type {
  GenerateImageRequest,
  GenerateImageResult,
  ImageGenerationInput,
} from "@src/services/image/index.ts";
import type { InspectImageResult } from "@src/services/media-processor/index.ts";
import {
  parseImageCommand,
  type ParsedGenerateImageCommand,
} from "./image.parse.ts";

export * from "./image.parse.ts";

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

async function readImageInputs(
  paths: readonly string[],
): Promise<ImageGenerationInput[]> {
  return Promise.all(
    paths.map(async (path) => {
      let metadata: Stats;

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
