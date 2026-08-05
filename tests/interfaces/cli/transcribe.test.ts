import { describe, expect, test } from "bun:test";

import {
  formatSpeechTranscriptionResult,
  parseTranscribeCommand,
} from "@src/interfaces/cli/commands/transcribe.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseTranscribeCommand", () => {
  test("parses explicit Groq and JSON timestamp options", () => {
    expect(
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "groq",
        "--model",
        "whisper-large-v3",
        "--language",
        "id",
        "--timestamps",
        "segment,word,segment",
        "--format",
        "json",
      ]),
    ).toEqual({
      inputPath: "recording.wav",
      provider: "groq",
      model: "whisper-large-v3",
      language: "id",
      timestamps: ["segment", "word"],
      format: "json",
    });
  });

  test("parses a dynamic 9router model and segment timestamps", () => {
    expect(
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "9router",
        "--model",
        "groq/whisper-large-v3",
        "--timestamps",
        "segment",
        "--format",
        "json",
      ]),
    ).toEqual({
      inputPath: "recording.wav",
      provider: "9router",
      model: "groq/whisper-large-v3",
      language: undefined,
      timestamps: ["segment"],
      format: "json",
    });
  });

  test("defaults to automatic provider and text output", () => {
    expect(parseTranscribeCommand(["recording.mp3"])).toEqual({
      inputPath: "recording.mp3",
      provider: undefined,
      model: undefined,
      language: undefined,
      timestamps: undefined,
      format: "text",
    });
  });

  test("rejects model ambiguity and text timestamps", () => {
    expect(() =>
      parseTranscribeCommand([
        "recording.wav",
        "--model",
        "whisper-large-v3",
      ]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseTranscribeCommand([
        "recording.wav",
        "--timestamps",
        "word",
      ]),
    ).toThrow("--timestamps requires --format json");
    expect(() =>
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "9router",
        "--timestamps",
        "word",
        "--format",
        "json",
      ]),
    ).toThrow("9router speech-to-text does not support word timestamps");
  });
});

describe("formatSpeechTranscriptionResult", () => {
  const result = {
    provider: "groq" as const,
    model: "whisper-large-v3-turbo" as const,
    text: "hello",
    durationMs: 10,
  };

  test("prints plain text by default", () => {
    expect(formatSpeechTranscriptionResult(result, "text")).toBe("hello\n");
  });

  test("prints normalized JSON", () => {
    expect(formatSpeechTranscriptionResult(result, "json")).toBe(
      `${JSON.stringify(result, null, 2)}\n`,
    );
  });
});
