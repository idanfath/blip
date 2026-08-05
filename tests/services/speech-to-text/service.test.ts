import { describe, expect, test } from "bun:test";

import {
  SpeechToTextService,
  selectSpeechToTextProvider,
  type GroqSpeechTranscriptionResult,
} from "@src/services/speech-to-text/index.ts";

const result: GroqSpeechTranscriptionResult = {
  provider: "groq",
  model: "whisper-large-v3-turbo",
  text: "hello",
  durationMs: 1,
};

describe("SpeechToTextService", () => {
  test("selects configured Groq and resolves its default model", async () => {
    let model: string | undefined;
    const service = new SpeechToTextService({
      config: {
        apiKey: "secret",
        timeoutMs: 1_000,
        defaultModel: "whisper-large-v3-turbo",
      },
      transcribe: async (request) => {
        model = request.model;
        return result;
      },
    });

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).resolves.toEqual(result);
    expect(model).toBe("whisper-large-v3-turbo");
  });

  test("explicit Groq model overrides configuration", async () => {
    const service = new SpeechToTextService({
      config: {
        apiKey: "secret",
        timeoutMs: 1_000,
        defaultModel: "whisper-large-v3-turbo",
      },
      transcribe: async (request) => ({
        ...result,
        model: request.model,
      }),
    });

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        provider: "groq",
        model: "whisper-large-v3",
      }),
    ).resolves.toMatchObject({ model: "whisper-large-v3" });
  });

  test("rejects runtime model ambiguity and missing configuration", async () => {
    const service = new SpeechToTextService({
      config: {
        timeoutMs: 1_000,
        defaultModel: "whisper-large-v3-turbo",
      },
      transcribe: async () => result,
    });

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "whisper-large-v3",
      } as never),
    ).rejects.toThrow("model selection requires provider groq");
    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).rejects.toThrow("no speech-to-text providers are configured");
  });

  test("enforces requested output postconditions", async () => {
    const service = new SpeechToTextService({
      config: {
        apiKey: "secret",
        timeoutMs: 1_000,
        defaultModel: "whisper-large-v3-turbo",
      },
      transcribe: async () => result,
    });

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        timestamps: ["segment"],
      }),
    ).rejects.toThrow("did not return requested segments");
  });
});

describe("selectSpeechToTextProvider", () => {
  test("selects explicit, default, and sole configured Groq", () => {
    expect(selectSpeechToTextProvider("groq", undefined, true)).toBe("groq");
    expect(selectSpeechToTextProvider(undefined, "groq", true)).toBe("groq");
    expect(selectSpeechToTextProvider(undefined, undefined, true)).toBe("groq");
  });

  test("rejects absent and unconfigured providers", () => {
    expect(() =>
      selectSpeechToTextProvider("groq", undefined, false),
    ).toThrow("speech-to-text provider is not configured: groq");
    expect(() =>
      selectSpeechToTextProvider(undefined, undefined, false),
    ).toThrow("no speech-to-text providers are configured");
  });
});
