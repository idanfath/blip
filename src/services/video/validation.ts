import {
  vertexVideoModels,
  videoAspectRatios,
  videoGenerationSeconds,
  type VertexVideoModel,
  type VideoAspectRatio,
  type VideoGenerationSeconds,
} from "./types.ts";

export function validateVideoPrompt(value: string): string {
  const prompt = value.trim();
  if (!prompt) throw new TypeError("video prompt must not be empty");
  return prompt;
}

export function validateVertexVideoModel(value: unknown): VertexVideoModel {
  if (
    typeof value !== "string" ||
    !(vertexVideoModels as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `Vertex video model must be one of: ${vertexVideoModels.join(", ")}`,
    );
  }
  return value as VertexVideoModel;
}

export function validateVideoGenerationSeconds(
  value: unknown,
): VideoGenerationSeconds {
  if (
    typeof value !== "number" ||
    !(videoGenerationSeconds as readonly number[]).includes(value)
  ) {
    throw new TypeError(
      `video seconds must be one of: ${videoGenerationSeconds.join(", ")}`,
    );
  }
  return value as VideoGenerationSeconds;
}

export function validateVideoAspectRatio(value: unknown): VideoAspectRatio {
  if (
    typeof value !== "string" ||
    !(videoAspectRatios as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `video aspect ratio must be one of: ${videoAspectRatios.join(", ")}`,
    );
  }
  return value as VideoAspectRatio;
}
