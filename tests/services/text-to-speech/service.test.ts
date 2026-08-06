import { describe, expect, test } from "bun:test";

import {
  TextToSpeechService,
  defaultTextToSpeechConfig,
  type DeepgramProviderTextToSpeechRequest,
  type DeepgramTextToSpeechResult,
} from "@src/services/text-to-speech/index.ts";

const audio = new Blob([new Uint8Array([1, 2])], { type: "audio/mpeg" });

function createDeepgramCapability(options?: {
  result?: Partial<DeepgramTextToSpeechResult>;
  onRequest?: (request: DeepgramProviderTextToSpeechRequest) => void;
}) {
  return {
    config: {
      apiKey: "fixture",
      defaultModel: "aura-2-thalia-en",
      timeoutMs: 1000,
    },
    async synthesize(
      request: DeepgramProviderTextToSpeechRequest,
    ): Promise<DeepgramTextToSpeechResult> {
      options?.onRequest?.(request);
      return {
        provider: "deepgram",
        model: request.model,
        format: request.format,
        contentType: "audio/mpeg",
        audio,
        durationMs: 10,
        ...options?.result,
      };
    },
  };
}

describe("TextToSpeechService", () => {
  test("uses Deepgram defaults and returns Blob without writing", async () => {
    let request: DeepgramProviderTextToSpeechRequest | undefined;
    let writes = 0;
    const service = new TextToSpeechService(
      createDeepgramCapability({ onRequest: (value) => (request = value) }),
      defaultTextToSpeechConfig,
      {
        writeOutputFile: async () => {
          writes += 1;
        },
      },
    );

    const result = await service.synthesize({ text: "hello" });

    expect(request).toMatchObject({
      text: "hello",
      model: "aura-2-thalia-en",
      format: "mp3",
    });
    expect(result.audio).toBe(audio);
    expect(result.outputPath).toBeUndefined();
    expect(writes).toBe(0);
  });

  test("writes requested audio and returns the resolved path", async () => {
    let writtenPath = "";
    let writtenBytes: Uint8Array | undefined;
    const service = new TextToSpeechService(
      createDeepgramCapability(),
      defaultTextToSpeechConfig,
      {
        writeOutputFile: async (path, contents) => {
          writtenPath = path;
          writtenBytes = contents as Uint8Array;
        },
      },
    );

    const result = await service.synthesize({
      text: "hello",
      outputPath: "storage/tts/example.mp3",
    });

    expect(writtenPath).toEndWith("/storage/tts/example.mp3");
    expect(Array.from(writtenBytes ?? [])).toEqual([1, 2]);
    expect(result.outputPath).toBe(writtenPath);
  });

  test("supports explicit dynamic Deepgram models", async () => {
    let model = "";
    const service = new TextToSpeechService(
      createDeepgramCapability({ onRequest: (request) => (model = request.model) }),
      defaultTextToSpeechConfig,
    );

    await service.synthesize({
      text: "hello",
      provider: "deepgram",
      model: "flux-haley-en",
    });

    expect(model).toBe("flux-haley-en");
  });

  test("rejects model ambiguity, output mismatch, and inconsistent results", async () => {
    let providerCalls = 0;
    const service = new TextToSpeechService(
      createDeepgramCapability({ onRequest: () => (providerCalls += 1) }),
      defaultTextToSpeechConfig,
    );

    await expect(
      service.synthesize({ text: "hello", model: "aura-2-thalia-en" } as never),
    ).rejects.toThrow("requires an explicit provider");
    await expect(
      service.synthesize({
        text: "hello",
        format: "wav",
        outputPath: "speech.mp3",
      }),
    ).rejects.toThrow("must use the .wav extension");
    await expect(
      service.synthesize({ text: "hello", overwrite: true }),
    ).rejects.toThrow("overwrite requires an output path");
    expect(providerCalls).toBe(0);

    const inconsistent = new TextToSpeechService(
      createDeepgramCapability({ result: { model: "aura-2-apollo-en" } }),
      defaultTextToSpeechConfig,
    );

    await expect(inconsistent.synthesize({ text: "hello" })).rejects.toThrow(
      "inconsistent result",
    );
  });
});
