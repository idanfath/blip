import type { GroqSpeechToTextModel, SpeechToTextProvider } from "./types.ts";

export { normalizeNineRouterBaseUrl } from "@src/shared/nine-router/client.ts";

export type GroqSpeechToTextConfig = {
  apiKey?: string;
  timeoutMs: number;
  defaultModel: GroqSpeechToTextModel;
};

export type NineRouterSpeechToTextConfig = {
  apiKey?: string;
  baseUrl: string;
  timeoutMs: number;
  defaultModel?: string;
};

export type SpeechToTextConfig = {
  defaultProvider?: SpeechToTextProvider;
  groq: GroqSpeechToTextConfig;
  nineRouter: NineRouterSpeechToTextConfig;
};

export const defaultGroqSpeechToTextConfig: GroqSpeechToTextConfig = {
  timeoutMs: 120_000,
  defaultModel: "whisper-large-v3-turbo",
};

export const defaultNineRouterSpeechToTextConfig: NineRouterSpeechToTextConfig =
  {
    baseUrl: "http://127.0.0.1:20128/v1",
    timeoutMs: 120_000,
  };

export const knownNineRouterGroqSpeechToTextModels = [
  "groq/whisper-large-v3",
  "groq/whisper-large-v3-turbo",
  "groq/distil-whisper-large-v3-en",
] as const;

export const knownNineRouterDeepgramSpeechToTextModels = [
  "dg/nova-3",
  "dg/nova-2",
  "dg/whisper-large",
  "dg/nova",
] as const;

export type NineRouterSpeechToTextRoute = "groq" | "dg";

export function validateNineRouterSpeechToTextModel(value: unknown): string {
  if (typeof value !== "string") {
    throw new TypeError("9Router speech-to-text model must be a string");
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("9Router speech-to-text model must not be empty");
  }

  if (normalized.length > 200) {
    throw new TypeError(
      "9Router speech-to-text model must not exceed 200 characters",
    );
  }

  if (/[\s\u0000-\u001f\u007f]/.test(normalized)) {
    throw new TypeError(
      "9Router speech-to-text model must not contain whitespace or control characters",
    );
  }

  if (!/^(groq|dg)\/[A-Za-z0-9._-]+$/.test(normalized)) {
    throw new TypeError(
      "9Router speech-to-text model must use groq/<model> or dg/<model>",
    );
  }

  return normalized;
}

export function readNineRouterSpeechToTextRoute(
  model: string,
): NineRouterSpeechToTextRoute {
  return model.startsWith("groq/") ? "groq" : "dg";
}
