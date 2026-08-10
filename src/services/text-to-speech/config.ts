import type {
  DeepgramTextToSpeechModel,
  NineRouterTextToSpeechModel,
  TextToSpeechFormat,
  TextToSpeechProvider,
} from "./types.ts";
import { validateNineRouterEdgeTextToSpeechModel } from "./providers/nine-router/edge-tts.ts";
import {
  nineRouterGoogleTextToSpeechLanguages,
  validateNineRouterGoogleTextToSpeechModel,
} from "./providers/nine-router/google-tts.ts";
import {
  knownNineRouterInworldTextToSpeechModels,
  validateNineRouterInworldTextToSpeechModel,
} from "./providers/nine-router/inworld.ts";

export type DeepgramTextToSpeechConfig = {
  apiKey?: string;
  defaultModel: DeepgramTextToSpeechModel;
  timeoutMs: number;
};

export type NineRouterTextToSpeechConfig = {
  apiKey?: string;
  baseUrl: string;
  defaultModel?: NineRouterTextToSpeechModel;
  timeoutMs: number;
};

export type TextToSpeechConfig = {
  outputDir: string;
  defaultFormat: TextToSpeechFormat;
  defaultProvider?: TextToSpeechProvider;
  modelCatalogCacheTtlMs: number;
  deepgram: DeepgramTextToSpeechConfig;
  nineRouter: NineRouterTextToSpeechConfig;
};

export const defaultDeepgramTextToSpeechConfig: DeepgramTextToSpeechConfig = {
  defaultModel: "aura-2-thalia-en",
  timeoutMs: 120_000,
};

export const defaultNineRouterTextToSpeechConfig: NineRouterTextToSpeechConfig =
  {
    baseUrl: "http://127.0.0.1:20128/v1",
    timeoutMs: 120_000,
  };

export const defaultTextToSpeechModelCatalogCacheTtlMs = 3_600_000;

export const defaultTextToSpeechConfig: TextToSpeechConfig = {
  outputDir: ".",
  defaultFormat: "mp3",
  modelCatalogCacheTtlMs: defaultTextToSpeechModelCatalogCacheTtlMs,
  deepgram: defaultDeepgramTextToSpeechConfig,
  nineRouter: defaultNineRouterTextToSpeechConfig,
};

export const knownDeepgramAuraTextToSpeechModels = [
  "aura-2-thalia-en",
  "aura-2-andromeda-en",
  "aura-2-apollo-en",
  "aura-2-celeste-es",
] as const;

export const knownDeepgramFluxTextToSpeechModels = [
  "flux-haley-en",
  "flux-heather-en",
  "flux-cole-en",
  "flux-alexis-en",
  "flux-priya-en",
  "flux-jack-en",
  "flux-bruce-en",
  "flux-rufus-en",
  "flux-drew-en",
  "flux-renee-en",
  "flux-marcus-en",
  "flux-sharon-en",
] as const;

export const deepgramTextToSpeechRoutes = ["aura", "flux"] as const;
export type DeepgramTextToSpeechRoute =
  (typeof deepgramTextToSpeechRoutes)[number];

export const nineRouterTextToSpeechRoutes = [
  "edge-tts",
  "google-tts",
  "inworld",
] as const;
export type NineRouterTextToSpeechRoute =
  (typeof nineRouterTextToSpeechRoutes)[number];

export const knownNineRouterEdgeTextToSpeechModels = [
  "edge-tts/en-US-AvaNeural",
  "edge-tts/id-ID-GadisNeural",
  "edge-tts/af-ZA-AdriNeural",
] as const;

export const knownNineRouterGoogleTextToSpeechModels = [
  "google-tts/en",
  "google-tts/id",
  "google-tts/gu",
  "google-tts/zh-CN",
] as const;

export {
  knownNineRouterInworldTextToSpeechModels,
  nineRouterGoogleTextToSpeechLanguages,
};

export function validateDeepgramTextToSpeechModel(
  value: unknown,
): DeepgramTextToSpeechModel {
  if (typeof value !== "string") {
    throw new TypeError("Deepgram text-to-speech model must be a string");
  }

  const normalized = value.trim().toLowerCase();

  if (!normalized) {
    throw new TypeError("Deepgram text-to-speech model must not be empty");
  }

  if (normalized.length > 200) {
    throw new TypeError(
      "Deepgram text-to-speech model must not exceed 200 characters",
    );
  }

  if (!/^(?:aura(?:-2)?|flux)-[a-z0-9]+-[a-z0-9]+$/.test(normalized)) {
    throw new TypeError(
      "Deepgram text-to-speech model must use aura-<voice>-<language>, aura-2-<voice>-<language>, or flux-<voice>-<language>",
    );
  }

  return normalized;
}

export function validateNineRouterTextToSpeechModel(
  value: unknown,
): NineRouterTextToSpeechModel {
  if (typeof value !== "string") {
    throw new TypeError("9Router text-to-speech model must be a string");
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("9Router text-to-speech model must not be empty");
  }

  if (normalized.length > 200) {
    throw new TypeError(
      "9Router text-to-speech model must not exceed 200 characters",
    );
  }

  if (/\s|[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new TypeError(
      "9Router text-to-speech model must not contain whitespace or control characters",
    );
  }

  const route = readNineRouterTextToSpeechRoute(normalized);

  if (route === "edge-tts") {
    return validateNineRouterEdgeTextToSpeechModel(normalized);
  }

  if (route === "google-tts") {
    return validateNineRouterGoogleTextToSpeechModel(normalized);
  }

  return validateNineRouterInworldTextToSpeechModel(normalized);
}

export function readNineRouterTextToSpeechRoute(
  model: NineRouterTextToSpeechModel,
): NineRouterTextToSpeechRoute {
  const route = model.split("/", 1)[0];

  if (
    route === undefined ||
    !(nineRouterTextToSpeechRoutes as readonly string[]).includes(route)
  ) {
    throw new TypeError(
      `9Router text-to-speech model must use one of: ${nineRouterTextToSpeechRoutes.join(", ")}`,
    );
  }

  return route as NineRouterTextToSpeechRoute;
}
