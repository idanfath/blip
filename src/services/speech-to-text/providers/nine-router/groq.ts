import type { SpeechTimestampGranularity } from "../../types.ts";
import { readOpenAICompatibleTranscription } from "../openai-compatible.ts";

export function createNineRouterGroqTranscription(options: {
  file: File;
  model: string;
  language?: string;
  timestamps: readonly SpeechTimestampGranularity[];
}) {
  if (options.timestamps.includes("word")) {
    throw new TypeError(
      "9Router Groq speech-to-text does not support word timestamps",
    );
  }

  return {
    request: {
      file: options.file,
      model: options.model,
      response_format: options.timestamps.includes("segment")
        ? ("verbose_json" as const)
        : ("json" as const),
      ...(options.language ? { language: options.language } : {}),
    },
    read(payload: unknown, durationMs: number) {
      return readOpenAICompatibleTranscription(payload, {
        providerLabel: "9Router Groq",
        timestamps: options.timestamps,
        durationMs,
      });
    },
  };
}
