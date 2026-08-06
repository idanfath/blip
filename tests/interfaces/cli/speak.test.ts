import { describe, expect, test } from "bun:test";

import {
  createDefaultSpeechOutputPath,
  parseSpeakCommand,
} from "@src/interfaces/cli/commands/speak.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseSpeakCommand", () => {
  test("parses Deepgram Aura synthesis with explicit output", () => {
    expect(
      parseSpeakCommand([
        "hello",
        "--provider",
        "deepgram",
        "--model",
        "aura-2-thalia-en",
        "--speed",
        "0.9",
        "--out",
        "speech.wav",
        "--force",
      ]),
    ).toEqual({
      text: "hello",
      provider: "deepgram",
      model: "aura-2-thalia-en",
      format: "wav",
      speed: 0.9,
      outputPath: "speech.wav",
      overwrite: true,
      play: false,
    });
  });

  test("parses play-only Flux synthesis", () => {
    expect(
      parseSpeakCommand([
        "appointment confirmed",
        "--provider",
        "deepgram",
        "--model",
        "flux-haley-en",
        "--format",
        "mp3",
        "--play",
      ]),
    ).toEqual({
      text: "appointment confirmed",
      provider: "deepgram",
      model: "flux-haley-en",
      format: "mp3",
      speed: undefined,
      outputPath: undefined,
      overwrite: false,
      play: true,
    });
  });

  test("defaults provider, format, persistence, and playback options", () => {
    expect(parseSpeakCommand(["hello"])).toEqual({
      text: "hello",
      provider: undefined,
      model: undefined,
      format: undefined,
      speed: undefined,
      outputPath: undefined,
      overwrite: false,
      play: false,
    });
  });

  test("rejects ambiguous and incompatible options", () => {
    expect(() =>
      parseSpeakCommand(["hello", "--model", "aura-2-thalia-en"]),
    ).toThrow("--model requires an explicit --provider");
    expect(() =>
      parseSpeakCommand([
        "hello",
        "--format",
        "mp3",
        "--out",
        "speech.wav",
      ]),
    ).toThrow("does not match output extension");
    expect(() => parseSpeakCommand(["hello", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() => parseSpeakCommand([])).toThrow(CliUsageError);
  });
});

describe("createDefaultSpeechOutputPath", () => {
  test("creates a deterministic file in the configured directory", () => {
    expect(createDefaultSpeechOutputPath("storage/tts", "flac", 123)).toEndWith(
      "/storage/tts/speech-123.flac",
    );
  });
});
