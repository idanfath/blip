import type { Stats } from "node:fs";
import { lstat, mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, extname, join, parse, resolve } from "node:path";

import type { ProviderRemoveImageBackgroundRequest } from "../types.ts";
import {
  ensureImageDestinationAvailable,
  validateDestination,
  validateInputPath,
} from "./image-files.ts";

export type PreparedBackgroundRemovalOutput = {
  inputPath: string;
  outputPath: string;
  temporaryPath: string;
  temporaryDirectory: string;
  removeSourceAfterWrite: boolean;
};

const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

export async function prepareBackgroundRemovalOutput(
  request: ProviderRemoveImageBackgroundRequest,
): Promise<PreparedBackgroundRemovalOutput> {
  validateDestination(request);
  const inputPath = await validateInputPath(request.inputPath);
  const destination = resolveDestination(inputPath, request);
  validatePngOutputPath(destination.outputPath);
  if (destination.outputPath !== inputPath && request.overwrite !== true)
    await ensureImageDestinationAvailable(destination.outputPath);
  const parent = dirname(destination.outputPath);
  await mkdir(parent, { recursive: true });
  const temporaryDirectory = await mkdtemp(join(parent, ".blip-rmbg-"));

  return {
    inputPath,
    ...destination,
    temporaryDirectory,
    temporaryPath: join(temporaryDirectory, "output.png"),
  };
}

export async function validatePngOutput(
  path: string,
  providerName: string,
): Promise<number> {
  let metadata: Stats;

  try {
    metadata = await lstat(path);
  } catch {
    throw new Error(`${providerName} did not produce an output image`);
  }

  if (!metadata.isFile() || metadata.size < pngSignature.byteLength) {
    throw new Error(`${providerName} did not produce a valid PNG image`);
  }

  const signature = new Uint8Array(
    await Bun.file(path).slice(0, pngSignature.byteLength).arrayBuffer(),
  );

  if (!signature.every((byte, index) => byte === pngSignature[index])) {
    throw new Error(`${providerName} did not produce a valid PNG image`);
  }

  return metadata.size;
}

export async function removeTemporaryBackgroundOutput(
  prepared: PreparedBackgroundRemovalOutput,
): Promise<void> {
  await rm(prepared.temporaryDirectory, { recursive: true, force: true });
}

function resolveDestination(
  inputPath: string,
  request: ProviderRemoveImageBackgroundRequest,
): Pick<
  PreparedBackgroundRemovalOutput,
  "outputPath" | "removeSourceAfterWrite"
> {
  if (request.outputPath !== undefined) {
    const trimmed = request.outputPath.trim();

    if (!trimmed) {
      throw new TypeError("image output path must not be empty");
    }

    const outputPath = resolve(trimmed);

    if (outputPath === inputPath) {
      throw new TypeError("use replace to replace the input image");
    }

    return {
      outputPath,
      removeSourceAfterWrite: false,
    };
  }

  const parts = parse(inputPath);

  if (request.replace === true) {
    if (parts.ext.toLowerCase() === ".png") {
      return {
        outputPath: inputPath,
        removeSourceAfterWrite: false,
      };
    }

    return {
      outputPath: join(parts.dir, `${parts.name}.png`),
      removeSourceAfterWrite: true,
    };
  }

  return {
    outputPath: join(parts.dir, `${parts.name}-rmbg.png`),
    removeSourceAfterWrite: false,
  };
}

function validatePngOutputPath(outputPath: string): void {
  if (extname(outputPath).toLowerCase() !== ".png") {
    throw new TypeError(
      "background removal output path must use .png extension",
    );
  }
}
