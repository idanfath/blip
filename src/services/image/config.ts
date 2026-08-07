import type { VertexImageModel } from "./types.ts";

export type VertexImageConfig = {
  apiKey?: string;
  baseUrl: string;
  defaultModel: VertexImageModel;
  timeoutMs: number;
};

export type ImageConfig = {
  outputDir: string;
  vertex: VertexImageConfig;
};

export const defaultImageConfig: ImageConfig = {
  outputDir: "storage/images",
  vertex: {
    baseUrl: "https://llm.notpa.id/v1",
    defaultModel: "vertex/gemini-3.1-flash-image",
    timeoutMs: 120_000,
  },
};

export function normalizeBifrostBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, "");
  let url: URL;

  try {
    url = new URL(normalized);
  } catch {
    throw new TypeError("Bifrost base URL must be a valid HTTP or HTTPS URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TypeError("Bifrost base URL must use HTTP or HTTPS");
  }

  return normalized;
}
