import { extname } from "node:path";

import {
  imageAspectRatios,
  imageInputExtensions,
  maxImageInputBytes,
  maxImageInputs,
  vertexImageModels,
  type ImageAspectRatio,
  type ImageGenerationInput,
  type VertexImageModel,
} from "./types.ts";

export type ValidatedImageGenerationInput = {
  content: Blob;
  fileName: string;
};

const imageMimeTypes: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

export function validateImagePrompt(value: string): string {
  const prompt = value.trim();

  if (!prompt) {
    throw new TypeError("image prompt must not be empty");
  }

  return prompt;
}

export function validateVertexImageModel(value: unknown): VertexImageModel {
  if (
    typeof value !== "string" ||
    !(vertexImageModels as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `Vertex image model must be one of: ${vertexImageModels.join(", ")}`,
    );
  }

  return value as VertexImageModel;
}

export function validateImageAspectRatio(value: unknown): ImageAspectRatio {
  if (
    typeof value !== "string" ||
    !(imageAspectRatios as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `image aspect ratio must be one of: ${imageAspectRatios.join(", ")}`,
    );
  }

  return value as ImageAspectRatio;
}

export function validateImageGenerationInputs(
  values: readonly ImageGenerationInput[] | undefined,
): ValidatedImageGenerationInput[] {
  if (values === undefined) {
    return [];
  }

  if (!Array.isArray(values)) {
    throw new TypeError("image generation inputs must be an array");
  }

  if (values.length > maxImageInputs) {
    throw new TypeError(
      `image generation supports at most ${maxImageInputs} input images`,
    );
  }

  return values.map(validateImageGenerationInput);
}

function validateImageGenerationInput(
  input: ImageGenerationInput,
): ValidatedImageGenerationInput {
  if (typeof input !== "object" || input === null) {
    throw new TypeError("image generation input is required");
  }

  if (!(input.content instanceof Blob)) {
    throw new TypeError("image generation input content must be a Blob");
  }

  if (input.content.size === 0) {
    throw new TypeError("image generation input must not be empty");
  }

  if (input.content.size > maxImageInputBytes) {
    throw new TypeError("image generation input must not exceed 7 MB");
  }

  const fileName = input.fileName.trim();

  if (!fileName) {
    throw new TypeError("image generation input filename must not be empty");
  }

  if (
    fileName.includes("\0") ||
    fileName.includes("/") ||
    fileName.includes("\\")
  ) {
    throw new TypeError(
      "image generation input filename must not contain a path",
    );
  }

  const extension = extname(fileName).toLowerCase();

  if (!(imageInputExtensions as readonly string[]).includes(extension)) {
    throw new TypeError(
      `unsupported image generation input extension: ${extension || "none"}`,
    );
  }

  const expectedMimeType = imageMimeTypes[extension];
  const mimeType = input.content.type.trim().toLowerCase();

  if (
    mimeType &&
    mimeType !== "application/octet-stream" &&
    mimeType !== expectedMimeType
  ) {
    throw new TypeError(
      `unsupported image generation input MIME type: ${mimeType}`,
    );
  }

  return {
    content:
      mimeType === expectedMimeType
        ? input.content
        : new Blob([input.content], { type: expectedMimeType }),
    fileName,
  };
}
