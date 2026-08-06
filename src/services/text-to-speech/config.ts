import type {
  DeepgramTextToSpeechModel,
  TextToSpeechFormat,
} from "./types.ts";

export type DeepgramTextToSpeechConfig = {
  apiKey?: string;
  defaultModel: DeepgramTextToSpeechModel;
  timeoutMs: number;
};

export type TextToSpeechConfig = {
  outputDir: string;
  defaultFormat: TextToSpeechFormat;
  deepgram: DeepgramTextToSpeechConfig;
};

export const defaultDeepgramTextToSpeechConfig: DeepgramTextToSpeechConfig = {
  defaultModel: "aura-2-thalia-en",
  timeoutMs: 120_000,
};

export const defaultTextToSpeechConfig: TextToSpeechConfig = {
  outputDir: "storage/tts",
  defaultFormat: "mp3",
  deepgram: defaultDeepgramTextToSpeechConfig,
};

export const knownDeepgramAuraTextToSpeechModels = [
  "aura-2-thalia-en",
  "aura-2-andromeda-en",
  "aura-2-apollo-en",
  "aura-2-celeste-es",
] as const;

export const knownDeepgramFluxTextToSpeechModels = [
  "flux-haley-en",
  "flux-alexis-en",
  "flux-jack-en",
  "flux-priya-en",
] as const;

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
