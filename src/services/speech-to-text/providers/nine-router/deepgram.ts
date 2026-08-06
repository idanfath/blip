import type { SpeechTimestampGranularity } from "../../types.ts";
import { readOpenAICompatibleTranscription } from "../openai-compatible.ts";

export function createNineRouterDeepgramTranscription(options: {
  file: File;
  model: string;
  language?: string;
  timestamps: readonly SpeechTimestampGranularity[];
}) {
  if (options.timestamps.length > 0) {
    throw new TypeError(
      "9Router Deepgram speech-to-text does not support timestamps",
    );
  }

  return {
    request: {
      file: options.file,
      model: options.model,
      ...(options.language ? { language: options.language } : {}),
    },
    read(payload: unknown, durationMs: number) {
      return readOpenAICompatibleTranscription(payload, {
        providerLabel: "9Router Deepgram",
        timestamps: [],
        durationMs,
      });
    },
  };
}
