import { describe, expect, test } from "bun:test";

import {
  SpeechToTextService,
  selectSpeechToTextProvider,
  type GroqProviderSpeechTranscriptionRequest,
  type GroqSpeechTranscriptionResult,
  type NineRouterProviderSpeechTranscriptionRequest,
  type NineRouterSpeechTranscriptionResult,
} from "@src/services/speech-to-text/index.ts";

const groqResult: GroqSpeechTranscriptionResult = {
  provider: "groq",
  model: "whisper-large-v3-turbo",
  text: "hello",
  durationMs: 1,
};

const nineRouterResult: NineRouterSpeechTranscriptionResult = {
  provider: "9router",
  model: "groq/whisper-large-v3",
  text: "hello",
  durationMs: 1,
};

function createGroqCapability(configured = true) {
  return {
    config: {
      ...(configured ? { apiKey: "fixture" } : {}),
      timeoutMs: 1_000,
      defaultModel: "whisper-large-v3-turbo" as const,
    },
    transcribe: async (_request: GroqProviderSpeechTranscriptionRequest) =>
      groqResult,
  };
}

function createNineRouterCapability(options?: {
  configured?: boolean;
  defaultModel?: string;
}) {
  const configured = options?.configured ?? false;
  const defaultModel = options?.defaultModel;

  return {
    config: {
      ...(configured ? { apiKey: "fixture" } : {}),
      baseUrl: "https://router.example/v1",
      timeoutMs: 1_000,
      ...(defaultModel ? { defaultModel } : {}),
    },
    transcribe: async (
      request: NineRouterProviderSpeechTranscriptionRequest,
    ) => ({
      ...nineRouterResult,
      model: request.model,
    }),
  };
}

describe("SpeechToTextService", () => {
  test("selects configured Groq and resolves its default model", async () => {
    let model: string | undefined;
    const groq = createGroqCapability();
    groq.transcribe = async (
      request: GroqProviderSpeechTranscriptionRequest,
    ) => {
      model = request.model;
      return groqResult;
    };
    const service = new SpeechToTextService(
      groq,
      createNineRouterCapability(),
    );

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).resolves.toEqual(groqResult);
    expect(model).toBe("whisper-large-v3-turbo");
  });

  test("selects 9router with an explicit dynamic model", async () => {
    const service = new SpeechToTextService(
      createGroqCapability(false),
      createNineRouterCapability({ configured: true }),
    );

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        provider: "9router",
        model: "groq/whisper-large-v3",
      }),
    ).resolves.toEqual(nineRouterResult);
  });

  test("requires a model when 9router is selected explicitly", async () => {
    const service = new SpeechToTextService(
      createGroqCapability(false),
      createNineRouterCapability({ configured: true }),
    );

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        provider: "9router",
      }),
    ).rejects.toThrow("9Router speech-to-text model is not configured");
  });

  test("uses the configured 9router default model", async () => {
    const service = new SpeechToTextService(
      createGroqCapability(false),
      createNineRouterCapability({
        configured: true,
        defaultModel: "groq/whisper-large-v3",
      }),
    );

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).resolves.toEqual(nineRouterResult);
  });

  test("rejects model ambiguity, missing configuration, and multiple providers", async () => {
    const missing = new SpeechToTextService(
      createGroqCapability(false),
      createNineRouterCapability(),
    );
    const ambiguous = new SpeechToTextService(
      createGroqCapability(),
      createNineRouterCapability({
        configured: true,
        defaultModel: "groq/whisper-large-v3",
      }),
    );

    await expect(
      missing.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "whisper-large-v3",
      } as never),
    ).rejects.toThrow("model selection requires an explicit provider");
    await expect(
      missing.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).rejects.toThrow("no speech-to-text providers are configured");
    await expect(
      ambiguous.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      }),
    ).rejects.toThrow("multiple speech-to-text providers are configured");
  });

  test("enforces requested output postconditions for the selected provider", async () => {
    const nineRouter = createNineRouterCapability({
      configured: true,
      defaultModel: "groq/whisper-large-v3",
    });
    nineRouter.transcribe = async (
      _request: NineRouterProviderSpeechTranscriptionRequest,
    ) => nineRouterResult;
    const service = new SpeechToTextService(
      createGroqCapability(false),
      nineRouter,
      "9router",
    );

    await expect(
      service.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        timestamps: ["segment"],
      }),
    ).rejects.toThrow("9Router transcription did not return requested segments");
  });
});

describe("selectSpeechToTextProvider", () => {
  test("selects explicit, default, and sole configured providers", () => {
    expect(
      selectSpeechToTextProvider("groq", undefined, true, false),
    ).toBe("groq");
    expect(
      selectSpeechToTextProvider(undefined, "9router", false, true),
    ).toBe("9router");
    expect(
      selectSpeechToTextProvider(undefined, undefined, false, true),
    ).toBe("9router");
  });

  test("rejects absent, unconfigured, and ambiguous providers", () => {
    expect(() =>
      selectSpeechToTextProvider("9router", undefined, true, false),
    ).toThrow("speech-to-text provider is not configured: 9router");
    expect(() =>
      selectSpeechToTextProvider(undefined, undefined, false, false),
    ).toThrow("no speech-to-text providers are configured");
    expect(() =>
      selectSpeechToTextProvider(undefined, undefined, true, true),
    ).toThrow("multiple speech-to-text providers are configured");
  });
});
