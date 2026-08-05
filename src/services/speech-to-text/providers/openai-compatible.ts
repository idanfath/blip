import OpenAI from "openai";

import type {
  SpeechTimestampGranularity,
  SpeechTranscriptSegment,
  SpeechTranscriptWord,
  SpeechTranscriptionResultBase,
} from "../types.ts";

export function createSpeechTranscriptionFile(audio: {
  content: Blob;
  fileName: string;
}): File {
  return new File([audio.content], audio.fileName, {
    type: audio.content.type,
  });
}

export function isOpenAICompatibleTimeout(error: unknown): boolean {
  return (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    (typeof error === "object" &&
      error !== null &&
      Reflect.get(error, "name") === "APIConnectionTimeoutError")
  );
}

export function readOpenAICompatibleStatus(
  error: unknown,
): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const status = Reflect.get(error, "status");
  return typeof status === "number" && Number.isInteger(status)
    ? status
    : undefined;
}

export function readOpenAICompatibleTranscription(
  payload: unknown,
  options: {
    providerLabel: string;
    timestamps: readonly SpeechTimestampGranularity[];
    durationMs: number;
  },
): SpeechTranscriptionResultBase {
  const record = readRecord(
    payload,
    `${options.providerLabel} transcription returned an invalid response`,
  );
  const text = readString(record, "text", true, options.providerLabel);
  const language = readOptionalString(record, "language");
  const audioDurationSeconds = readOptionalNumber(
    record,
    "duration",
    options.providerLabel,
  );

  return {
    text: normalizeTranscriptText(text),
    ...(language ? { language } : {}),
    ...(options.timestamps.includes("segment")
      ? { segments: readSegments(record.segments, options.providerLabel) }
      : {}),
    ...(options.timestamps.includes("word")
      ? { words: readWords(record.words, options.providerLabel) }
      : {}),
    ...(audioDurationSeconds !== undefined
      ? { audioDurationMs: secondsToMilliseconds(audioDurationSeconds) }
      : {}),
    durationMs: options.durationMs,
  };
}

function readSegments(
  value: unknown,
  providerLabel: string,
): SpeechTranscriptSegment[] {
  if (!Array.isArray(value)) {
    throw new Error(
      `${providerLabel} transcription returned invalid segment timestamps`,
    );
  }

  return value
    .map((item) => {
      const record = readRecord(
        item,
        `${providerLabel} transcription returned invalid segment timestamps`,
      );
      return {
        startMs: readTimestamp(record, "start", "segment", providerLabel),
        endMs: readTimestamp(record, "end", "segment", providerLabel),
        text: readString(record, "text", false, providerLabel).trim(),
      };
    })
    .sort(compareTimedTranscriptItems)
    .map((item) => validateTimedTranscriptItem(item, providerLabel));
}

function readWords(
  value: unknown,
  providerLabel: string,
): SpeechTranscriptWord[] {
  if (!Array.isArray(value)) {
    throw new Error(
      `${providerLabel} transcription returned invalid word timestamps`,
    );
  }

  return value
    .map((item) => {
      const record = readRecord(
        item,
        `${providerLabel} transcription returned invalid word timestamps`,
      );
      return {
        startMs: readTimestamp(record, "start", "word", providerLabel),
        endMs: readTimestamp(record, "end", "word", providerLabel),
        text: readString(record, "word", false, providerLabel).trim(),
      };
    })
    .sort(compareTimedTranscriptItems)
    .map((item) => validateTimedTranscriptItem(item, providerLabel));
}

function validateTimedTranscriptItem<
  T extends { startMs: number; endMs: number; text: string },
>(item: T, providerLabel: string): T {
  if (item.endMs < item.startMs || !item.text) {
    throw new Error(
      `${providerLabel} transcription returned invalid timestamp data`,
    );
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
  providerLabel: string,
): number {
  const value = record[key];

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(
      `${providerLabel} transcription returned invalid ${label} timestamps`,
    );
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
  providerLabel: string,
): string {
  const value = record[key];

  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    throw new Error(
      `${providerLabel} transcription returned an invalid response`,
    );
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
  providerLabel: string,
): number | undefined {
  const value = record[key];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(
      `${providerLabel} transcription returned an invalid response`,
    );
  }

  return value;
}
