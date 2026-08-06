import { describe, expect, test } from "bun:test";

import {
  defaultNineRouterSpeechToTextConfig,
  NineRouterSpeechToTextProvider,
} from "@src/services/speech-to-text/index.ts";

describe("NineRouterSpeechToTextProvider", () => {
  test("posts OpenAI-compatible multipart audio and normalizes segments", async () => {
    let invocation:
      | {
          input: string;
          authorization?: string;
          userAgent?: string;
          body: {
            get(name: string): unknown;
            getAll(name: string): unknown[];
          };
        }
      | undefined;
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
        baseUrl: "https://router.example/v1/",
        defaultModel: "groq/whisper-large-v3",
      },
      async (input, init) => {
        if (!input.toString().startsWith("https://router.example/")) {
          return new Response("");
        }

        const request =
          input instanceof globalThis.Request
            ? input
            : new globalThis.Request(
                input.toString(),
                init as unknown as RequestInit,
              );
        invocation = {
          input: request.url,
          authorization: request.headers.get("authorization") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
          body: await request.formData(),
        };
        return Response.json({
          text: " hello world ",
          language: "en",
          duration: 2.5,
          segments: [{ start: 0, end: 2.5, text: " hello world " }],
          x_groq: { id: "request-fixture" },
        });
      },
    );

    const result = await provider.transcribe({
      audio: {
        content: new Blob(["audio"], { type: "audio/wav" }),
        fileName: "recording.wav",
      },
      model: "groq/whisper-large-v3",
      language: "EN",
      timestamps: ["segment"],
    });

    expect(invocation?.input).toBe(
      "https://router.example/v1/audio/transcriptions",
    );
    expect(invocation?.authorization).toBe("Bearer fixture");
    expect(invocation?.userAgent).toBe("Blip/1.0");
    expect(invocation?.body.get("model")).toBe("groq/whisper-large-v3");
    expect(invocation?.body.get("response_format")).toBe("verbose_json");
    expect(invocation?.body.get("language")).toBe("en");
    expect(invocation?.body.getAll("timestamp_granularities[]")).toEqual([]);
    const file = invocation?.body.get("file");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("recording.wav");
    expect(result).toMatchObject({
      provider: "9router",
      model: "groq/whisper-large-v3",
      text: "hello world",
      language: "en",
      audioDurationMs: 2500,
      segments: [{ startMs: 0, endMs: 2500, text: "hello world" }],
    });
    expect(result.words).toBeUndefined();
  });

  test("posts Deepgram multipart audio without a response format", async () => {
    let body: { get(name: string): unknown } | undefined;
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
        baseUrl: "https://router.example/v1",
      },
      async (input, init) => {
        if (!input.toString().startsWith("https://router.example/")) {
          return new Response("");
        }

        const request =
          input instanceof Request
            ? input
            : new Request(input.toString(), init as RequestInit);
        body = await request.formData();
        return Response.json({ text: " deepgram text " });
      },
    );

    const result = await provider.transcribe({
      audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      model: "dg/nova-3",
      language: "EN",
    });

    expect(body?.get("model")).toBe("dg/nova-3");
    expect(body?.get("language")).toBe("en");
    expect(body?.get("response_format")).toBeNull();
    expect(result).toMatchObject({
      provider: "9router",
      model: "dg/nova-3",
      text: "deepgram text",
    });
  });

  test("omits segments when they were not requested", async () => {
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
      },
      async (input) =>
        input.toString() === "data:,"
          ? new Response("")
          : Response.json({
              text: "hello",
              segments: [{ start: 0, end: 1, text: "hello" }],
            }),
    );

    const result = await provider.transcribe({
      audio: { content: new Blob(["x"]), fileName: "audio.mp3" },
      model: "groq/whisper-large-v3-turbo",
    });

    expect(result.segments).toBeUndefined();
    expect(result.words).toBeUndefined();
  });

  test("rejects route-specific timestamps and invalid models before network access", async () => {
    let calls = 0;
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
      },
      async () => {
        calls += 1;
        return Response.json({ text: "hello" });
      },
    );
    const audio = { content: new Blob(["x"]), fileName: "audio.wav" };

    await expect(
      provider.transcribe({
        audio,
        model: "groq/whisper-large-v3",
        timestamps: ["word"],
      }),
    ).rejects.toThrow("Groq speech-to-text does not support word timestamps");
    await expect(
      provider.transcribe({
        audio,
        model: "dg/nova-3",
        timestamps: ["segment"],
      }),
    ).rejects.toThrow("Deepgram speech-to-text does not support timestamps");
    await expect(
      provider.transcribe({
        audio,
        model: "other/model",
      }),
    ).rejects.toThrow("must use groq/<model> or dg/<model>");
    expect(calls).toBe(0);
  });

  test("fails when requested segments are missing", async () => {
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
      },
      async (input) =>
        input.toString() === "data:,"
          ? new Response("")
          : Response.json({ text: "hello" }),
    );

    await expect(
      provider.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "groq/whisper-large-v3",
        timestamps: ["segment"],
      }),
    ).rejects.toThrow("invalid segment timestamps");
  });

  test("disables retries and maps status failures", async () => {
    let endpointCalls = 0;
    const provider = new NineRouterSpeechToTextProvider(
      {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: "fixture",
        baseUrl: "https://router.example/v1",
      },
      async (input) => {
        if (input.toString().startsWith("https://router.example/")) {
          endpointCalls += 1;
          return new Response("private response", { status: 429 });
        }

        return new Response("");
      },
    );

    await expect(
      provider.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "groq/whisper-large-v3",
      }),
    ).rejects.toThrow("9Router transcription was rate limited");
    expect(endpointCalls).toBe(1);
  });
});
