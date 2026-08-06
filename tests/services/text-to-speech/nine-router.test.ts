import { describe, expect, test } from "bun:test";

import {
  NineRouterTextToSpeechProvider,
  defaultNineRouterTextToSpeechConfig,
  validateNineRouterTextToSpeechModel,
} from "@src/services/text-to-speech/index.ts";

describe("NineRouterTextToSpeechProvider", () => {
  test("lists dynamic Edge voices", async () => {
    let request: Request | undefined;
    const provider = new NineRouterTextToSpeechProvider(
      defaultNineRouterTextToSpeechConfig,
      async (input, init) => {
        request = new Request(input.toString(), init);
        return Response.json([
          {
            ShortName: "id-ID-GadisNeural",
            Locale: "id-ID",
            Gender: "Female",
          },
        ]);
      },
    );

    const result = await provider.listModels({ route: "edge-tts" });

    expect(request?.url).toContain("speech.platform.bing.com");
    expect(result.routes[0]?.models[0]).toEqual({
      model: "edge-tts/id-ID-GadisNeural",
      source: "dynamic",
      name: "Gadis",
      family: "Edge TTS",
      languages: ["id"],
      languageNames: ["Indonesian"],
      locale: "id-ID",
      voice: "Gadis",
      gender: "female",
    });
  });

  test("lists built-in Google language models without fetching", async () => {
    let calls = 0;
    const provider = new NineRouterTextToSpeechProvider(
      defaultNineRouterTextToSpeechConfig,
      async () => {
        calls += 1;
        return Response.json({});
      },
    );

    const result = await provider.listModels({ route: "google-tts" });

    expect(calls).toBe(0);
    expect(result.routes[0]?.models).toContainEqual({
      model: "google-tts/id",
      source: "built-in",
      name: "Indonesian",
      family: "Google TTS",
      languages: ["id"],
      languageNames: ["Indonesian"],
    });
  });

  test("lists Inworld models and dynamic voices", async () => {
    let request: Request | undefined;
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
        baseUrl: "https://router.example/v1",
      },
      async (input, init) => {
        request = new Request(input.toString(), init);
        return Response.json({
          object: "list",
          data: [
            {
              id: "Shaun",
              name: "Shaun",
              lang: "en",
              gender: "Male",
            },
          ],
        });
      },
    );

    const result = await provider.listModels({ route: "inworld" });

    expect(request?.url).toBe(
      "https://router.example/v1/audio/voices?provider=inworld",
    );
    expect(request?.headers.get("authorization")).toBe("Bearer fixture");
    expect(result.routes[0]?.models.map((model) => model.model)).toEqual([
      "inworld-tts-1.5-mini",
      "inworld-tts-1.5-max",
    ]);
    expect(result.routes[0]?.voices).toEqual([
      {
        voice: "Shaun",
        source: "dynamic",
        name: "Shaun",
        languages: ["en"],
        languageNames: ["English"],
        gender: "male",
      },
    ]);
  });

  test("keeps Inworld models when voice discovery is unavailable", async () => {
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => new Response("private", { status: 502 }),
    );

    const result = await provider.listModels({ route: "inworld" });

    expect(result.routes[0]?.models).toHaveLength(2);
    expect(result.routes[0]?.voices).toBeUndefined();
    expect(result.routes[0]?.warnings?.[0]).toContain("status 502");
  });

  test("rejects unknown model-list routes before fetching", async () => {
    let calls = 0;
    const provider = new NineRouterTextToSpeechProvider(
      defaultNineRouterTextToSpeechConfig,
      async () => {
        calls += 1;
        return Response.json({});
      },
    );

    await expect(provider.listModels({ route: "nvidia" })).rejects.toThrow(
      "must be one of: edge-tts, google-tts, inworld",
    );
    expect(calls).toBe(0);
  });

  test.each([
    ["edge-tts/id-ID-GadisNeural", "halo"],
    ["google-tts/id", "halo"],
    ["inworld/inworld-tts-1.5-mini/Shaun", "hello"],
  ] as const)("posts %s and returns binary MP3", async (model, text) => {
    let request: Request | undefined;
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
        baseUrl: "https://router.example/v1/",
      },
      async (input, init) => {
        request = new Request(input.toString(), init);
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "audio/mp3" },
        });
      },
    );

    const result = await provider.synthesize({
      text: ` ${text} `,
      model,
      format: "mp3",
    });

    expect(request?.url).toBe("https://router.example/v1/audio/speech");
    expect(request?.headers.get("authorization")).toBe("Bearer fixture");
    expect(request?.headers.get("content-type")).toBe("application/json");
    expect(request?.headers.get("user-agent")).toBe("Blip/1.0");
    expect(await request?.json()).toEqual({ model, input: text });
    expect(result).toMatchObject({
      provider: "9router",
      model,
      format: "mp3",
      contentType: "audio/mp3",
      characterCount: text.length,
    });
    expect(Array.from(new Uint8Array(await result.audio.arrayBuffer()))).toEqual([
      1, 2, 3,
    ]);
  });

  test("accepts audio/mpeg responses", async () => {
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () =>
        new Response(new Uint8Array([1]), {
          headers: { "content-type": "audio/mpeg; charset=binary" },
        }),
    );

    const result = await provider.synthesize({
      text: "hello",
      model: "edge-tts/en-US-AvaNeural",
      format: "mp3",
    });

    expect(result.contentType).toBe("audio/mpeg");
    expect(result.audio.type).toBe("audio/mpeg");
  });

  test("rejects unsupported routes, formats, and speed before fetching", async () => {
    let calls = 0;
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => {
        calls += 1;
        return new Response(new Uint8Array([1]), {
          headers: { "content-type": "audio/mp3" },
        });
      },
    );

    await expect(
      provider.synthesize({
        text: "hello",
        model: "nvidia/fastpitch/voice",
        format: "mp3",
      }),
    ).rejects.toThrow("must use one of");
    await expect(
      provider.synthesize({
        text: "hello",
        model: "edge-tts/en-US-AvaNeural",
        format: "wav",
      }),
    ).rejects.toThrow("supports only MP3");
    await expect(
      provider.synthesize({
        text: "hello",
        model: "google-tts/en",
        format: "mp3",
        speed: 1,
      }),
    ).rejects.toThrow("does not support speed");
    expect(calls).toBe(0);
  });

  test("enforces route-specific text limits", async () => {
    let calls = 0;
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => {
        calls += 1;
        return new Response(new Uint8Array([1]), {
          headers: { "content-type": "audio/mp3" },
        });
      },
    );

    await expect(
      provider.synthesize({
        text: "x".repeat(201),
        model: "google-tts/en",
        format: "mp3",
      }),
    ).rejects.toThrow("Google TTS text-to-speech text must not exceed 200");
    await expect(
      provider.synthesize({
        text: "x".repeat(2001),
        model: "edge-tts/en-US-AvaNeural",
        format: "mp3",
      }),
    ).rejects.toThrow("Edge TTS text-to-speech text must not exceed 2000");
    await expect(
      provider.synthesize({
        text: "x".repeat(2001),
        model: "inworld/inworld-tts-1.5-mini/Shaun",
        format: "mp3",
      }),
    ).rejects.toThrow("Inworld text-to-speech text must not exceed 2000");
    expect(calls).toBe(0);
  });

  test("validates route model shapes", () => {
    expect(
      validateNineRouterTextToSpeechModel("edge-tts/id-ID-GadisNeural"),
    ).toBe("edge-tts/id-ID-GadisNeural");
    expect(validateNineRouterTextToSpeechModel("google-tts/zh-cn")).toBe(
      "google-tts/zh-CN",
    );
    expect(
      validateNineRouterTextToSpeechModel(
        "inworld/inworld-tts-1.5-max/Shaun",
      ),
    ).toBe("inworld/inworld-tts-1.5-max/Shaun");
    expect(() =>
      validateNineRouterTextToSpeechModel("google-tts/xx"),
    ).toThrow("supported codes");
    expect(() =>
      validateNineRouterTextToSpeechModel("inworld/inworld-tts-1.5-mini"),
    ).toThrow("<model-id>/<voice-id>");
  });

  test("maps malformed responses and status failures safely", async () => {
    const wrongType = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => Response.json({ error: "private" }),
    );

    await expect(
      wrongType.synthesize({
        text: "hello",
        model: "google-tts/en",
        format: "mp3",
      }),
    ).rejects.toThrow("unexpected content type");

    const unavailable = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
        apiKey: "fixture",
      },
      async () => new Response("private", { status: 502 }),
    );

    await expect(
      unavailable.synthesize({
        text: "hello",
        model: "edge-tts/en-US-AvaNeural",
        format: "mp3",
      }),
    ).rejects.toThrow("service is unavailable");
  });

  test("maps timeout without exposing transport details", async () => {
    const provider = new NineRouterTextToSpeechProvider(
      {
        ...defaultNineRouterTextToSpeechConfig,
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
        model: "google-tts/en",
        format: "mp3",
      }),
    ).rejects.toThrow("request timed out");
  });
});
