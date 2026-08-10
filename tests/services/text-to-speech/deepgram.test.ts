import { describe, expect, test } from "bun:test";

import {
  DeepgramTextToSpeechProvider,
  defaultDeepgramTextToSpeechConfig,
} from "@src/services/text-to-speech/index.ts";

describe("DeepgramTextToSpeechProvider", () => {
  test("lists dynamic Aura models", async () => {
    let request: Request | undefined;
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async (input, init) => {
        request = new Request(input.toString(), init);
        return Response.json({
          languages: { en: "English", "en-US": "English (United States)" },
          tts: [
            {
              name: "thalia",
              canonical_name: "aura-2-thalia-en",
              architecture: "aura-2",
              languages: ["en", "en-US"],
              metadata: {
                display_name: "Thalia",
                tags: ["feminine"],
              },
            },
          ],
        });
      },
    );

    const result = await provider.listModels({ route: "aura" });

    expect(request?.method).toBe("GET");
    expect(request?.url).toBe("https://api.deepgram.com/v1/models");
    expect(request?.headers.get("authorization")).toBe("Token fixture");
    expect(result).toEqual({
      provider: "deepgram",
      routes: [
        {
          route: "aura",
          models: [
            {
              model: "aura-2-thalia-en",
              source: "dynamic",
              name: "Thalia",
              family: "Aura 2",
              languages: ["en", "en-US"],
              languageNames: ["English", "English (United States)"],
              voice: "Thalia",
              gender: "female",
            },
          ],
        },
      ],
    });
  });

  test("lists built-in Flux models without fetching", async () => {
    let calls = 0;
    const provider = new DeepgramTextToSpeechProvider(
      defaultDeepgramTextToSpeechConfig,
      async () => {
        calls += 1;
        return Response.json({});
      },
    );

    const result = await provider.listModels({ route: "flux" });

    expect(calls).toBe(0);
    expect(result.routes[0]?.models[0]).toMatchObject({
      model: "flux-haley-en",
      source: "built-in",
      family: "Flux",
      languages: ["en"],
    });
  });

  test("rejects unknown model-list routes before fetching", async () => {
    let calls = 0;
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => {
        calls += 1;
        return Response.json({});
      },
    );

    await expect(provider.listModels({ route: "other" })).rejects.toThrow(
      "must be one of: aura, flux",
    );
    expect(calls).toBe(0);
  });

  test("posts Aura text and returns binary WAV audio", async () => {
    let request: Request | undefined;
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async (input, init) => {
        request = new Request(input.toString(), init);
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: {
            "content-type": "audio/wav",
            "dg-char-count": "5",
          },
        });
      },
    );

    const result = await provider.synthesize({
      text: " hello ",
      model: "aura-2-thalia-en",
      format: "wav",
      speed: 0.9,
    });

    expect(request?.url).toBe(
      "https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&container=wav&speed=0.9",
    );
    expect(request?.headers.get("authorization")).toBe("Token fixture");
    expect(request?.headers.get("content-type")).toBe("application/json");
    expect(request?.headers.get("user-agent")).toBe("Blip/1.0");
    expect(await request?.json()).toEqual({ text: "hello" });
    expect(result).toMatchObject({
      provider: "deepgram",
      model: "aura-2-thalia-en",
      format: "wav",
      contentType: "audio/wav",
      characterCount: 5,
    });
    expect(result.audio.type).toBe("audio/wav");
    expect(
      Array.from(new Uint8Array(await result.audio.arrayBuffer())),
    ).toEqual([1, 2, 3]);
  });

  test("routes Flux models to v2 and returns MP3 audio", async () => {
    let url = "";
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async (input) => {
        url = input.toString();
        return new Response(new Uint8Array([9]), {
          headers: { "content-type": "audio/mpeg" },
        });
      },
    );

    const result = await provider.synthesize({
      text: "hello",
      model: "flux-haley-en",
      format: "mp3",
    });

    expect(url).toBe(
      "https://api.deepgram.com/v2/speak?model=flux-haley-en&encoding=mp3",
    );
    expect(result.model).toBe("flux-haley-en");
    expect(result.contentType).toBe("audio/mpeg");
  });

  test.each([
    ["mp3", "encoding=mp3", "audio/mpeg"],
    ["wav", "encoding=linear16&container=wav", "audio/wav"],
    ["ogg", "encoding=opus&container=ogg", "audio/ogg"],
    ["flac", "encoding=flac", "audio/flac"],
    ["aac", "encoding=aac", "audio/aac"],
  ] as const)(
    "maps %s output deterministically",
    async (format, query, contentType) => {
      let url = "";
      const provider = new DeepgramTextToSpeechProvider(
        {
          ...defaultDeepgramTextToSpeechConfig,
          apiKey: "fixture",
        },
        async (input) => {
          url = input.toString();
          return new Response(new Uint8Array([1]), {
            headers: { "content-type": `${contentType}; charset=binary` },
          });
        },
      );

      const result = await provider.synthesize({
        text: "hello",
        model: "aura-2-thalia-en",
        format,
      });

      expect(url).toContain(query);
      expect(result.contentType).toBe(contentType);
    },
  );

  test("rejects unsupported route options before fetching", async () => {
    let calls = 0;
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => {
        calls += 1;
        return new Response(new Uint8Array([1]), {
          headers: { "content-type": "audio/mpeg" },
        });
      },
    );

    await expect(
      provider.synthesize({
        text: "hello",
        model: "flux-haley-en",
        format: "mp3",
        speed: 1.1,
      }),
    ).rejects.toThrow("Flux batch text-to-speech does not support speed");
    await expect(
      provider.synthesize({
        text: "x".repeat(2001),
        model: "aura-2-thalia-en",
        format: "mp3",
      }),
    ).rejects.toThrow("must not exceed 2000 characters");
    await expect(
      provider.synthesize({
        text: "hello",
        model: "nova-3",
        format: "mp3",
      }),
    ).rejects.toThrow("must use aura");
    expect(calls).toBe(0);
  });

  test("rejects malformed successful responses and maps failures", async () => {
    const wrongType = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => Response.json({ error: "private" }),
    );

    await expect(
      wrongType.synthesize({
        text: "hello",
        model: "aura-2-thalia-en",
        format: "mp3",
      }),
    ).rejects.toThrow("unexpected content type");

    const rateLimited = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => new Response("private", { status: 429 }),
    );

    await expect(
      rateLimited.synthesize({
        text: "hello",
        model: "aura-2-thalia-en",
        format: "mp3",
      }),
    ).rejects.toThrow("was rate limited");
  });

  test("maps timeout without exposing transport details", async () => {
    const provider = new DeepgramTextToSpeechProvider(
      {
        ...defaultDeepgramTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => {
        const error = new Error("private transport");
        error.name = "TimeoutError";
        throw error;
      },
    );

    await expect(
      provider.synthesize({
        text: "hello",
        model: "aura-2-thalia-en",
        format: "mp3",
      }),
    ).rejects.toThrow("request timed out");
  });
});
