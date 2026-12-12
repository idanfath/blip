import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  formatSpeechTranscriptionResult,
  parseTranscribeCommand,
  resolveTranscriptionOutputPath,
  writeSpeechTranscriptionOutput,
} from "@src/interfaces/cli/commands/transcribe.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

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
        "--out",
        "transcript.json",
        "--force",
      ]),
    ).toEqual({
      inputPath: "recording.wav",
      provider: "groq",
      model: "whisper-large-v3",
      language: "id",
      timestamps: ["segment", "word"],
      trimSilence: false,
      format: "json",
      outputPath: "transcript.json",
      overwrite: true,
    });
  });

  test("parses route-aware 9router models", () => {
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
      trimSilence: false,
      format: "json",
      outputPath: undefined,
      overwrite: false,
    });
    expect(
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "9router",
        "--model",
        "dg/nova-3",
        "--language",
        "en",
      ]),
    ).toEqual({
      inputPath: "recording.wav",
      provider: "9router",
      model: "dg/nova-3",
      language: "en",
      timestamps: undefined,
      trimSilence: false,
      format: "text",
      outputPath: undefined,
      overwrite: false,
    });
  });

  test("defaults to automatic provider and text output", () => {
    expect(parseTranscribeCommand(["recording.mp3"])).toEqual({
      inputPath: "recording.mp3",
      provider: undefined,
      model: undefined,
      language: undefined,
      timestamps: undefined,
      trimSilence: false,
      format: "text",
      outputPath: undefined,
      overwrite: false,
    });
  });

  test("allows timestamps with leading and trailing silence trimming", () => {
    expect(
      parseTranscribeCommand([
        "interview.mp4",
        "--trim-silence",
        "--timestamps",
        "segment",
        "--format",
        "json",
      ]),
    ).toEqual({
      inputPath: "interview.mp4",
      provider: undefined,
      model: undefined,
      language: undefined,
      timestamps: ["segment"],
      trimSilence: true,
      format: "json",
      outputPath: undefined,
      overwrite: false,
    });
  });

  test("rejects model ambiguity and text timestamps", () => {
    expect(() =>
      parseTranscribeCommand(["recording.wav", "--model", "whisper-large-v3"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseTranscribeCommand(["recording.wav", "--timestamps", "word"]),
    ).toThrow("--timestamps requires --format json");
    expect(() => parseTranscribeCommand(["recording.wav", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() =>
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "9router",
        "--model",
        "groq/whisper-large-v3",
        "--timestamps",
        "word",
        "--format",
        "json",
      ]),
    ).toThrow("9router groq speech-to-text does not support word timestamps");
    expect(() =>
      parseTranscribeCommand([
        "recording.wav",
        "--provider",
        "9router",
        "--model",
        "dg/nova-3",
        "--timestamps",
        "segment",
        "--format",
        "json",
      ]),
    ).toThrow("9router deepgram speech-to-text does not support timestamps");
  });

  test("keeps model, timestamp, and overwrite error precedence", () => {
    const options = ["recording.wav", "--timestamps", "word", "--force"];

    expect(() =>
      parseTranscribeCommand([...options, "--model", "invalid"]),
    ).toThrow("--model requires an explicit --provider");
    expect(() => parseTranscribeCommand(options)).toThrow(
      "--timestamps requires --format json",
    );
    expect(() =>
      parseTranscribeCommand([
        ...options,
        "--format",
        "json",
        "--provider",
        "groq",
        "--model",
        "invalid",
      ]),
    ).toThrow("--force requires --out");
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

  test("writes output safely and overwrites only when requested", async () => {
    const directory = await makeTemporaryDirectory();
    const outputPath = join(directory, "transcript.txt");

    expect(resolveTranscriptionOutputPath(outputPath, "text")).toBe(
      resolve(outputPath),
    );
    expect(() =>
      resolveTranscriptionOutputPath("transcript.txt", "json"),
    ).toThrow("--out must use .json");

    await writeSpeechTranscriptionOutput(outputPath, "first\n", false);
    await expect(
      writeSpeechTranscriptionOutput(outputPath, "second\n", false),
    ).rejects.toThrow("transcription output file already exists");
    await writeSpeechTranscriptionOutput(outputPath, "second\n", true);
    expect(await readFile(outputPath, "utf8")).toBe("second\n");
  });
});

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-transcribe-cli-test-"));
  temporaryDirectories.push(path);
  return path;
}
