import OpenAI from "openai";

import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";

import type { GroqSpeechToTextConfig } from "../config.ts";
import {
  groqSpeechToTextModels,
  type GroqProviderSpeechTranscriptionRequest,
  type GroqSpeechTranscriptionResult,
  type SpeechTimestampGranularity,
  type SpeechTranscriptSegment,
  type SpeechTranscriptWord,
} from "../types.ts";
import { validateProviderSpeechTranscriptionRequest } from "../validation.ts";

const GROQ_OPENAI_BASE_URL = "https://api.groq.com/openai/v1";

export class GroqSpeechToTextProvider {
  constructor(
    readonly config: GroqSpeechToTextConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async transcribe(
    request: GroqProviderSpeechTranscriptionRequest,
  ): Promise<GroqSpeechTranscriptionResult> {
    const startedAt = performance.now();
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("Groq API key is not configured");
    }

    if (!(groqSpeechToTextModels as readonly string[]).includes(request.model)) {
      throw new TypeError(`unknown Groq speech-to-text model: ${request.model}`);
    }

    const validated = validateProviderSpeechTranscriptionRequest(request);
    const language = validateGroqLanguage(validated.language);
    const client = new OpenAI({
      apiKey,
      baseURL: GROQ_OPENAI_BASE_URL,
      fetch: this.fetchFn,
      logLevel: "off",
      maxRetries: 0,
      timeout: this.config.timeoutMs,
    });
    const file = new File(
      [validated.audio.content],
      validated.audio.fileName,
      { type: validated.audio.content.type },
    );
    let response: Response;

    try {
      response = await client.audio.transcriptions
        .create(
          {
            file,
            model: request.model,
            response_format: "verbose_json",
            ...(language ? { language } : {}),
            ...(validated.timestamps.length > 0
              ? { timestamp_granularities: [...validated.timestamps] }
              : {}),
          },
          { signal: validated.signal },
        )
        .asResponse();
    } catch (error) {
      throw createGroqRequestError(error);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Groq transcription returned invalid JSON");
    }

    return readGroqTranscriptionResult(
      payload,
      request.model,
      validated.timestamps,
      Math.round(performance.now() - startedAt),
    );
  }
}

function validateGroqLanguage(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new TypeError(
      "Groq transcription language must be a two-letter ISO 639-1 code",
    );
  }

  return normalized;
}

function createGroqRequestError(error: unknown): Error {
  if (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    (typeof error === "object" &&
      error !== null &&
      Reflect.get(error, "name") === "APIConnectionTimeoutError")
  ) {
    return new Error("Groq transcription request timed out");
  }

  if (typeof error === "object" && error !== null) {
    const status = Reflect.get(error, "status");

    if (typeof status === "number" && Number.isInteger(status)) {
      return createGroqStatusError(status);
    }
  }

  return new Error("Groq transcription request failed");
}

function createGroqStatusError(status: number): Error {
  if (status === 401 || status === 403) {
    return new Error("Groq API key is invalid or unauthorized");
  }

  if (status === 413) {
    return new Error("Groq audio upload is too large");
  }

  if (status === 400 || status === 422) {
    return new Error("Groq rejected the transcription request");
  }

  if (status === 429) {
    return new Error("Groq transcription was rate limited");
  }

  if (status >= 500) {
    return new Error("Groq transcription service is unavailable");
  }

  return new Error(`Groq transcription failed with status ${status}`);
}

function readGroqTranscriptionResult(
  payload: unknown,
  model: GroqSpeechTranscriptionResult["model"],
  timestamps: readonly SpeechTimestampGranularity[],
  durationMs: number,
): GroqSpeechTranscriptionResult {
  const record = readRecord(
    payload,
    "Groq transcription returned an invalid response",
  );
  const text = readString(record, "text", true);
  const language = readOptionalString(record, "language");
  const audioDurationSeconds = readOptionalNumber(record, "duration");
  const includeSegments = timestamps.includes("segment");
  const includeWords = timestamps.includes("word");

  return {
    provider: "groq",
    model,
    text: normalizeTranscriptText(text),
    ...(language ? { language } : {}),
    ...(includeSegments ? { segments: readSegments(record.segments) } : {}),
    ...(includeWords ? { words: readWords(record.words) } : {}),
    ...(audioDurationSeconds !== undefined
      ? { audioDurationMs: secondsToMilliseconds(audioDurationSeconds) }
      : {}),
    durationMs,
  };
}

function readSegments(value: unknown): SpeechTranscriptSegment[] {
  if (!Array.isArray(value)) {
    throw new Error("Groq transcription returned invalid segment timestamps");
  }

  return value
    .map((item) => {
      const record = readRecord(
        item,
        "Groq transcription returned invalid segment timestamps",
      );
      return {
        startMs: readTimestamp(record, "start", "segment"),
        endMs: readTimestamp(record, "end", "segment"),
        text: readString(record, "text", false).trim(),
      };
    })
    .sort(compareTimedTranscriptItems)
    .map(validateTimedTranscriptItem);
}

function readWords(value: unknown): SpeechTranscriptWord[] {
  if (!Array.isArray(value)) {
    throw new Error("Groq transcription returned invalid word timestamps");
  }

  return value
    .map((item) => {
      const record = readRecord(
        item,
        "Groq transcription returned invalid word timestamps",
      );
      return {
        startMs: readTimestamp(record, "start", "word"),
        endMs: readTimestamp(record, "end", "word"),
        text: readString(record, "word", false).trim(),
      };
    })
    .sort(compareTimedTranscriptItems)
    .map(validateTimedTranscriptItem);
}

function validateTimedTranscriptItem<
  T extends { startMs: number; endMs: number; text: string },
>(item: T): T {
  if (item.endMs < item.startMs || !item.text) {
    throw new Error("Groq transcription returned invalid timestamp data");
  }

  return item;
}

function compareTimedTranscriptItems(
  left: { startMs: number; endMs: number },
  right: { startMs: number; endMs: number },
): number {
  return left.startMs - right.startMs || left.endMs - right.endMs;
}

function readTimestamp(
  record: Record<string, unknown>,
  key: string,
  label: string,
): number {
  const value = record[key];

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`Groq transcription returned invalid ${label} timestamps`);
  }

  return secondsToMilliseconds(value);
}

function secondsToMilliseconds(value: number): number {
  return Math.round(value * 1000);
}

function normalizeTranscriptText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

function readRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }

  return value as Record<string, unknown>;
}

function readString(
  record: Record<string, unknown>,
  key: string,
  allowEmpty: boolean,
): string {
  const value = record[key];

  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    throw new Error("Groq transcription returned an invalid response");
  }

  return value;
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readOptionalNumber(
  record: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = record[key];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("Groq transcription returned an invalid response");
  }

  return value;
}
