import { randomUUID } from "node:crypto";
import { constants, copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, extname, join, parse, resolve } from "node:path";

import type { ProviderRemoveImageBackgroundRequest } from "../types.ts";

export type PreparedBackgroundRemovalOutput = {
  inputPath: string;
  outputPath: string;
  temporaryPath: string;
  replaceSamePath: boolean;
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
  await validateDestinationAvailability(
    destination,
    request.overwrite === true,
  );
  await mkdir(dirname(destination.outputPath), { recursive: true });

  return {
    inputPath,
    ...destination,
    temporaryPath: join(
      dirname(destination.outputPath),
      `.${basename(destination.outputPath)}.${randomUUID()}.blip-rmbg.png`,
    ),
  };
}

export async function validatePngOutput(
  path: string,
  providerName: string,
): Promise<number> {
  let metadata;

  try {
    metadata = await stat(path);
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

export async function commitBackgroundRemovalOutput(
  prepared: PreparedBackgroundRemovalOutput,
  overwrite: boolean,
): Promise<void> {
  if (prepared.replaceSamePath) {
    await rename(prepared.temporaryPath, prepared.inputPath);
    return;
  }

  try {
    await copyFile(
      prepared.temporaryPath,
      prepared.outputPath,
      overwrite ? 0 : constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(
        `image output file already exists: ${prepared.outputPath}`,
      );
    }

    throw error;
  }

  if (prepared.removeSourceAfterWrite) {
    await rm(prepared.inputPath);
  }
}

export async function removeTemporaryBackgroundOutput(
  prepared: PreparedBackgroundRemovalOutput,
): Promise<void> {
  await rm(prepared.temporaryPath, { force: true });
}

function validateDestination(
  request: ProviderRemoveImageBackgroundRequest,
): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("image output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("image overwrite requires an explicit output path");
  }
}

async function validateInputPath(value: string): Promise<string> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("image input path must not be empty");
  }

  const inputPath = resolve(trimmed);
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

function resolveDestination(
  inputPath: string,
  request: ProviderRemoveImageBackgroundRequest,
): Omit<PreparedBackgroundRemovalOutput, "inputPath" | "temporaryPath"> {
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
      replaceSamePath: false,
      removeSourceAfterWrite: false,
    };
  }

  const parts = parse(inputPath);

  if (request.replace === true) {
    if (parts.ext.toLowerCase() === ".png") {
      return {
        outputPath: inputPath,
        replaceSamePath: true,
        removeSourceAfterWrite: false,
      };
    }

    return {
      outputPath: join(parts.dir, `${parts.name}.png`),
      replaceSamePath: false,
      removeSourceAfterWrite: true,
    };
  }

  return {
    outputPath: join(parts.dir, `${parts.name}-rmbg.png`),
    replaceSamePath: false,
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

async function validateDestinationAvailability(
  destination: Omit<
    PreparedBackgroundRemovalOutput,
    "inputPath" | "temporaryPath"
  >,
  overwrite: boolean,
): Promise<void> {
  if (destination.replaceSamePath || overwrite) {
    return;
  }

  try {
    await stat(destination.outputPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }

    throw error;
  }

  throw new Error(
    `image output file already exists: ${destination.outputPath}`,
  );
}
