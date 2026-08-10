import { extname } from "node:path";

import {
  speechAudioExtensions,
  speechTimestampGranularities,
  type ProviderSpeechTranscriptionRequest,
  type SpeechAudioInput,
  type SpeechTimestampGranularity,
} from "./types.ts";

export type ValidatedSpeechAudioInput = {
  content: Blob;
  fileName: string;
};

export type ValidatedProviderSpeechTranscriptionRequest = {
  audio: ValidatedSpeechAudioInput;
  language?: string;
  timestamps: SpeechTimestampGranularity[];
  signal?: AbortSignal;
};

export function validateProviderSpeechTranscriptionRequest(
  request: ProviderSpeechTranscriptionRequest,
): ValidatedProviderSpeechTranscriptionRequest {
  const language = request.language?.trim();

  if (request.language !== undefined && !language) {
    throw new TypeError("speech transcription language must not be empty");
  }

  return {
    audio: validateSpeechAudioInput(request.audio),
    ...(language ? { language } : {}),
    timestamps: validateSpeechTimestampGranularities(request.timestamps),
    signal: request.signal,
  };
}

export function validateSpeechTimestampGranularities(
  values: readonly SpeechTimestampGranularity[] | undefined,
): SpeechTimestampGranularity[] {
  if (values === undefined) {
    return [];
  }

  if (!Array.isArray(values)) {
    throw new TypeError("speech timestamp granularities must be an array");
  }

  const normalized: SpeechTimestampGranularity[] = [];

  for (const value of values) {
    if (!(speechTimestampGranularities as readonly string[]).includes(value)) {
      throw new TypeError(`unknown speech timestamp granularity: ${value}`);
    }

    if (!normalized.includes(value)) {
      normalized.push(value);
    }
  }

  return normalized;
}

function validateSpeechAudioInput(
  audio: SpeechAudioInput,
): ValidatedSpeechAudioInput {
  if (typeof audio !== "object" || audio === null) {
    throw new TypeError("speech transcription audio is required");
  }

  if (!(audio.content instanceof Blob)) {
    throw new TypeError("speech transcription audio content must be a Blob");
  }

  if (audio.content.size === 0) {
    throw new TypeError("speech transcription audio must not be empty");
  }

  const fileName = audio.fileName.trim();

  if (!fileName) {
    throw new TypeError(
      "speech transcription audio filename must not be empty",
    );
  }

  if (
    fileName.includes("\0") ||
    fileName.includes("/") ||
    fileName.includes("\\")
  ) {
    throw new TypeError(
      "speech transcription audio filename must not contain a path",
    );
  }

  const extension = extname(fileName).toLowerCase();

  if (!(speechAudioExtensions as readonly string[]).includes(extension)) {
    throw new TypeError(
      `unsupported speech transcription audio extension: ${extension || "none"}`,
    );
  }

  const mimeType = audio.content.type.trim().toLowerCase();

  if (
    mimeType &&
    mimeType !== "application/octet-stream" &&
    !mimeType.startsWith("audio/")
  ) {
    throw new TypeError(
      `unsupported speech transcription audio MIME type: ${mimeType}`,
    );
  }

  return { content: audio.content, fileName };
}
