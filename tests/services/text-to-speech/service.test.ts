import { describe, expect, test } from "bun:test";

import {
  TextToSpeechService,
  defaultTextToSpeechConfig,
  selectTextToSpeechProvider,
  type DeepgramProviderTextToSpeechRequest,
  type DeepgramTextToSpeechResult,
  type NineRouterProviderTextToSpeechRequest,
  type NineRouterTextToSpeechResult,
  type ProviderTextToSpeechModelListRequest,
  type TextToSpeechModelCatalog,
} from "@src/services/text-to-speech/index.ts";

const audio = new Blob([new Uint8Array([1, 2])], { type: "audio/mpeg" });

function createDeepgramCapability(options?: {
  apiKey?: string;
  result?: Partial<DeepgramTextToSpeechResult>;
  onListModels?: (request: ProviderTextToSpeechModelListRequest) => void;
  onRequest?: (request: DeepgramProviderTextToSpeechRequest) => void;
}) {
  return {
    config: {
      apiKey: options?.apiKey ?? "fixture",
      defaultModel: "aura-2-thalia-en",
      timeoutMs: 1000,
    },
    async listModels(
      request: ProviderTextToSpeechModelListRequest = {},
    ): Promise<TextToSpeechModelCatalog> {
      options?.onListModels?.(request);
      return {
        provider: "deepgram",
        routes: [
          {
            route: request.route ?? "aura",
            models: [
              {
                model: "aura-2-celeste-es",
                source: "dynamic",
                family: "Aura 2",
                languages: ["es"],
                languageNames: ["Spanish"],
              },
              {
                model: "aura-2-thalia-en",
                source: "dynamic",
                family: "Aura 2",
                languages: ["en"],
                languageNames: ["English"],
              },
            ],
          },
        ],
      };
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

function createNineRouterCapability(options?: {
  apiKey?: string;
  defaultModel?: string;
  result?: Partial<NineRouterTextToSpeechResult>;
  onRequest?: (request: NineRouterProviderTextToSpeechRequest) => void;
}) {
  return {
    config: {
      apiKey: options?.apiKey,
      baseUrl: "https://router.example/v1",
      defaultModel: options?.defaultModel,
      timeoutMs: 1000,
    },
    async listModels(
      request: ProviderTextToSpeechModelListRequest = {},
    ): Promise<TextToSpeechModelCatalog> {
      return {
        provider: "9router",
        routes: [
          {
            route: request.route ?? "google-tts",
            models: [
              {
                model: "google-tts/en",
                source: "built-in",
                languages: ["en"],
                languageNames: ["English"],
              },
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
    },
    async synthesize(
      request: NineRouterProviderTextToSpeechRequest,
    ): Promise<NineRouterTextToSpeechResult> {
      options?.onRequest?.(request);
      return {
        provider: "9router",
        model: request.model,
        format: "mp3",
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
      createNineRouterCapability(),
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
      createNineRouterCapability(),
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

  test("supports explicit Deepgram and 9Router models", async () => {
    let deepgramModel = "";
    let nineRouterModel = "";
    const service = new TextToSpeechService(
      createDeepgramCapability({
        onRequest: (request) => (deepgramModel = request.model),
      }),
      createNineRouterCapability({
        apiKey: "router",
        onRequest: (request) => (nineRouterModel = request.model),
      }),
      { ...defaultTextToSpeechConfig, defaultProvider: "deepgram" },
    );

    await service.synthesize({
      text: "hello",
      provider: "deepgram",
      model: "flux-haley-en",
    });
    await service.synthesize({
      text: "halo",
      provider: "9router",
      model: "google-tts/id",
    });

    expect(deepgramModel).toBe("flux-haley-en");
    expect(nineRouterModel).toBe("google-tts/id");
  });

  test("uses the configured 9Router default model", async () => {
    let request: NineRouterProviderTextToSpeechRequest | undefined;
    const service = new TextToSpeechService(
      createDeepgramCapability({ apiKey: "" }),
      createNineRouterCapability({
        apiKey: "router",
        defaultModel: "edge-tts/id-ID-GadisNeural",
        onRequest: (value) => (request = value),
      }),
      defaultTextToSpeechConfig,
    );

    const result = await service.synthesize({ text: "halo" });

    expect(result.provider).toBe("9router");
    expect(request?.model).toBe("edge-tts/id-ID-GadisNeural");
  });

  test("lists provider models and filters by language", async () => {
    const service = new TextToSpeechService(
      createDeepgramCapability(),
      createNineRouterCapability({ apiKey: "router" }),
      defaultTextToSpeechConfig,
    );

    const deepgram = await service.listModels({
      provider: "deepgram",
      route: "aura",
      language: "Spanish",
    });
    const nineRouter = await service.listModels({
      provider: "9router",
      route: "google-tts",
      language: "id",
    });

    expect(deepgram.routes[0]?.models.map((model) => model.model)).toEqual([
      "aura-2-celeste-es",
    ]);
    expect(nineRouter.routes[0]?.models.map((model) => model.model)).toEqual([
      "google-tts/id",
    ]);
  });

  test("caches model catalogs before language filtering and refreshes explicitly", async () => {
    let listCalls = 0;
    const entries = new Map<string, unknown>();
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown): void {
        entries.set(`${namespace}:${key}`, value);
      },
    };
    const service = new TextToSpeechService(
      createDeepgramCapability({ onListModels: () => (listCalls += 1) }),
      createNineRouterCapability(),
      defaultTextToSpeechConfig,
      { cache },
    );

    const spanish = await service.listModels({
      provider: "deepgram",
      route: " AURA ",
      language: "Spanish",
    });
    const english = await service.listModels({
      provider: "deepgram",
      route: "aura",
      language: "English",
    });
    await service.listModels({
      provider: "deepgram",
      route: "aura",
      fresh: true,
    });
    await service.listModels({ provider: "deepgram", route: "flux" });

    expect(spanish.routes[0]?.models.map((model) => model.model)).toEqual([
      "aura-2-celeste-es",
    ]);
    expect(english.routes[0]?.models.map((model) => model.model)).toEqual([
      "aura-2-thalia-en",
    ]);
    expect(listCalls).toBe(3);
  });

  test("does not cache warning-bearing model catalogs", async () => {
    let listCalls = 0;
    const entries = new Map<string, unknown>();
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown): void {
        entries.set(`${namespace}:${key}`, value);
      },
    };
    const nineRouter = {
      ...createNineRouterCapability({ apiKey: "router" }),
      async listModels(): Promise<TextToSpeechModelCatalog> {
        listCalls += 1;
        return {
          provider: "9router",
          routes: [
            {
              route: "inworld",
              models: [],
              warnings: ["voice discovery unavailable"],
            },
          ],
        };
      },
    };
    const service = new TextToSpeechService(
      createDeepgramCapability(),
      nineRouter,
      defaultTextToSpeechConfig,
      { cache },
    );

    await service.listModels({ provider: "9router", route: "inworld" });
    await service.listModels({ provider: "9router", route: "inworld" });

    expect(listCalls).toBe(2);
    expect(entries.size).toBe(0);
  });

  test("rejects empty model language filters", async () => {
    const service = new TextToSpeechService(
      createDeepgramCapability(),
      createNineRouterCapability(),
      defaultTextToSpeechConfig,
    );

    await expect(
      service.listModels({ provider: "deepgram", language: " " }),
    ).rejects.toThrow("language filter must not be empty");
  });

  test("rejects model ambiguity, output mismatch, and inconsistent results", async () => {
    let providerCalls = 0;
    const service = new TextToSpeechService(
      createDeepgramCapability({ onRequest: () => (providerCalls += 1) }),
      createNineRouterCapability(),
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
      createNineRouterCapability(),
      defaultTextToSpeechConfig,
    );

    await expect(inconsistent.synthesize({ text: "hello" })).rejects.toThrow(
      "inconsistent result",
    );
  });
});

describe("selectTextToSpeechProvider", () => {
  test("selects explicit, default, and sole configured providers", () => {
    expect(selectTextToSpeechProvider("deepgram", undefined, true, true)).toBe(
      "deepgram",
    );
    expect(selectTextToSpeechProvider(undefined, "9router", true, true)).toBe(
      "9router",
    );
    expect(selectTextToSpeechProvider(undefined, undefined, false, true)).toBe(
      "9router",
    );
  });

  test("rejects missing and ambiguous providers", () => {
    expect(() =>
      selectTextToSpeechProvider("9router", undefined, true, false),
    ).toThrow("not configured: 9router");
    expect(() =>
      selectTextToSpeechProvider(undefined, undefined, true, true),
    ).toThrow("multiple text-to-speech providers");
    expect(() =>
      selectTextToSpeechProvider(undefined, undefined, false, false),
    ).toThrow("no text-to-speech providers");
  });
});
