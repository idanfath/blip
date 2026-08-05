import type {
  GroqSpeechToTextModel,
  SpeechToTextProvider,
} from "./types.ts";

export type GroqSpeechToTextConfig = {
  apiKey?: string;
  timeoutMs: number;
  defaultModel: GroqSpeechToTextModel;
};

export type SpeechToTextConfig = {
  defaultProvider?: SpeechToTextProvider;
  groq: GroqSpeechToTextConfig;
};

export const defaultGroqSpeechToTextConfig: GroqSpeechToTextConfig = {
  timeoutMs: 120_000,
  defaultModel: "whisper-large-v3-turbo",
};
