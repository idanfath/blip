import { describe, expect, test } from "bun:test";

import {
  createDefaultSpeechOutputPath,
  formatTextToSpeechModelCatalog,
  parseSpeakCommand,
} from "@src/interfaces/cli/commands/speak.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";
import type { TextToSpeechModelCatalog } from "@src/services/text-to-speech/index.ts";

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
      operation: "synthesize",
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

  test("parses 9Router Edge TTS synthesis", () => {
    expect(
      parseSpeakCommand([
        "halo dunia",
        "--provider",
        "9router",
        "--model",
        "edge-tts/id-ID-GadisNeural",
        "--out",
        "speech.mp3",
        "--play",
      ]),
    ).toEqual({
      operation: "synthesize",
      text: "halo dunia",
      provider: "9router",
      model: "edge-tts/id-ID-GadisNeural",
      format: "mp3",
      speed: undefined,
      outputPath: "speech.mp3",
      overwrite: false,
      play: true,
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
      operation: "synthesize",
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

  test("parses filtered JSON model listing without text", () => {
    expect(
      parseSpeakCommand([
        "--list-models",
        "--provider",
        "9router",
        "--route",
        "edge-tts",
        "--language",
        "id",
        "--fresh",
        "--json",
      ]),
    ).toEqual({
      operation: "list-models",
      provider: "9router",
      route: "edge-tts",
      language: "id",
      fresh: true,
      json: true,
    });
  });

  test("defaults provider, format, persistence, and playback options", () => {
    expect(parseSpeakCommand(["hello"])).toEqual({
      operation: "synthesize",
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

  test("validates each format and uses the last valid repeated option", () => {
    expect(
      parseSpeakCommand(["hello", "--format", "wav", "--format", "mp3"]),
    ).toHaveProperty("format", "mp3");
    expect(() =>
      parseSpeakCommand(["hello", "--format", "invalid", "--format", "mp3"]),
    ).toThrow("unknown text-to-speech format: invalid");
    expect(() => parseSpeakCommand(["hello", "--out", "--force"])).toThrow(
      "--out requires a value",
    );
  });

  test("rejects ambiguous and incompatible options", () => {
    expect(() =>
      parseSpeakCommand(["hello", "--model", "aura-2-thalia-en"]),
    ).toThrow("--model requires an explicit --provider");
    expect(() =>
      parseSpeakCommand(["hello", "--format", "mp3", "--out", "speech.wav"]),
    ).toThrow("does not match output extension");
    expect(() => parseSpeakCommand(["hello", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() =>
      parseSpeakCommand([
        "hello",
        "--provider",
        "9router",
        "--model",
        "google-tts/en",
        "--speed",
        "1",
      ]),
    ).toThrow("--speed is not supported");
    expect(() =>
      parseSpeakCommand([
        "hello",
        "--provider",
        "9router",
        "--model",
        "google-tts/en",
        "--format",
        "wav",
      ]),
    ).toThrow("supports only MP3");
    expect(() =>
      parseSpeakCommand([
        "hello",
        "--provider",
        "9router",
        "--model",
        "nvidia/fastpitch/voice",
      ]),
    ).toThrow("must use one of");
    expect(() =>
      parseSpeakCommand(["--list-models", "--provider", "deepgram", "--play"]),
    ).toThrow("cannot be combined with synthesis options");
    expect(() => parseSpeakCommand(["--list-models"])).toThrow(
      "requires --provider",
    );
    expect(() =>
      parseSpeakCommand(["hello", "--list-models", "--provider", "deepgram"]),
    ).toThrow("does not accept synthesis text");
    expect(() => parseSpeakCommand(["hello", "--json"])).toThrow(
      "require --list-models",
    );
    expect(() => parseSpeakCommand(["hello", "--fresh"])).toThrow(
      "--fresh requires --list-models",
    );
    expect(() => parseSpeakCommand([])).toThrow(CliUsageError);
  });
});

describe("formatTextToSpeechModelCatalog", () => {
  const catalog: TextToSpeechModelCatalog = {
    provider: "9router",
    routes: [
      {
        route: "edge-tts",
        models: [
          {
            model: "edge-tts/id-ID-GadisNeural",
            source: "dynamic",
            family: "Edge TTS",
            languages: ["id"],
            languageNames: ["Indonesian"],
            locale: "id-ID",
            voice: "Gadis",
            gender: "female",
          },
        ],
      },
      {
        route: "google-tts",
        models: [
          {
            model: "google-tts/id",
            source: "built-in",
            languages: ["id"],
            languageNames: ["Indonesian"],
          },
        ],
      },
    ],
  };

  test("formats provider summary", () => {
    const output = formatTextToSpeechModelCatalog(catalog);

    expect(output).toContain("ROUTE");
    expect(output).toContain("edge-tts");
    expect(output).toContain("1 voices across 1 languages");
    expect(output).toContain("google-tts");
    expect(output).toContain("1 language models");
  });

  test("formats detailed model rows", () => {
    const output = formatTextToSpeechModelCatalog(
      { ...catalog, routes: catalog.routes.slice(0, 1) },
      true,
    );

    expect(output).toContain("edge-tts/id-ID-GadisNeural");
    expect(output).toContain("Indonesian");
    expect(output).toContain("id-ID");
    expect(output).toContain("Gadis");
    expect(output).toContain("female");
  });
});

describe("createDefaultSpeechOutputPath", () => {
  test("creates a deterministic file in the configured directory", () => {
    expect(createDefaultSpeechOutputPath("storage/tts", "flac", 123)).toEndWith(
      "/storage/tts/speech-123.flac",
    );
  });
});
