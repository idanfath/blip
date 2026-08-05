import { describe, expect, test } from "bun:test";

import {
  defaultGroqSpeechToTextConfig,
  GroqSpeechToTextProvider,
} from "@src/services/speech-to-text/index.ts";

describe("GroqSpeechToTextProvider", () => {
  test("posts multipart audio and normalizes requested timestamps", async () => {
    let invocation:
      | {
          input: string;
          authorization?: string;
          body?: {
            get(name: string): unknown;
            getAll(name: string): unknown[];
          };
          contentType?: string;
        }
      | undefined;
    const provider = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey: "groq-secret" },
      async (input, init) => {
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
          body: await request.formData(),
          contentType: request.headers.get("content-type") ?? undefined,
        };
        return Response.json({
          text: " hello world ",
          language: "en",
          duration: 2.5,
          segments: [{ start: 0, end: 2.5, text: " hello world " }],
          words: [
            { start: 0, end: 1, word: "hello" },
            { start: 1.1, end: 2.5, word: "world" },
          ],
        });
      },
    );

    const result = await provider.transcribe({
      audio: {
        content: new Blob(["audio"], { type: "audio/wav" }),
        fileName: "recording.wav",
      },
      model: "whisper-large-v3",
      language: "EN",
      timestamps: ["segment", "word"],
    });

    expect(invocation?.input).toBe(
      "https://api.groq.com/openai/v1/audio/transcriptions",
    );
    expect(invocation?.authorization).toBe("Bearer groq-secret");
    expect(invocation?.contentType).toStartWith("multipart/form-data;");
    expect(invocation?.body?.get("model")).toBe("whisper-large-v3");
    expect(invocation?.body?.get("response_format")).toBe("verbose_json");
    expect(invocation?.body?.get("language")).toBe("en");
    expect(invocation?.body?.getAll("timestamp_granularities[]")).toEqual([
      "segment",
      "word",
    ]);
    const file = invocation?.body?.get("file");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("recording.wav");
    expect(result).toMatchObject({
      provider: "groq",
      model: "whisper-large-v3",
      text: "hello world",
      language: "en",
      audioDurationMs: 2500,
      segments: [{ startMs: 0, endMs: 2500, text: "hello world" }],
      words: [
        { startMs: 0, endMs: 1000, text: "hello" },
        { startMs: 1100, endMs: 2500, text: "world" },
      ],
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  test("omits unrequested timestamp arrays", async () => {
    const provider = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey: "secret" },
      async () =>
        Response.json({
          text: "hello",
          segments: [{ start: 0, end: 1, text: "hello" }],
        }),
    );

    const result = await provider.transcribe({
      audio: { content: new Blob(["x"]), fileName: "audio.mp3" },
      model: "whisper-large-v3-turbo",
    });

    expect(result.segments).toBeUndefined();
    expect(result.words).toBeUndefined();
  });

  test("rejects bad language and malformed requested timestamps", async () => {
    let calls = 0;
    const language = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey: "secret" },
      async () => {
        calls += 1;
        return Response.json({ text: "hello" });
      },
    );

    await expect(
      language.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "whisper-large-v3-turbo",
        language: "en-US",
      }),
    ).rejects.toThrow("two-letter ISO 639-1 code");
    expect(calls).toBe(0);

    const malformed = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey: "secret" },
      async () => Response.json({ text: "hello" }),
    );
    await expect(
      malformed.transcribe({
        audio: { content: new Blob(["x"]), fileName: "audio.wav" },
        model: "whisper-large-v3-turbo",
        timestamps: ["word"],
      }),
    ).rejects.toThrow("invalid word timestamps");
  });

  test("disables retries and maps failures without exposing credentials or response bodies", async () => {
    const apiKey = "private-groq-key";
    let limitedCalls = 0;
    const limited = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey },
      async (input) => {
        if (input.toString().startsWith("https://api.groq.com/")) {
          limitedCalls += 1;
        }
        return new Response("private response", { status: 429 });
      },
    );
    const failed = new GroqSpeechToTextProvider(
      { ...defaultGroqSpeechToTextConfig, apiKey },
      async () => {
        throw new Error(apiKey);
      },
    );
    const request = {
      audio: { content: new Blob(["x"]), fileName: "audio.wav" },
      model: "whisper-large-v3-turbo" as const,
    };

    await expect(limited.transcribe(request)).rejects.toThrow(
      "Groq transcription was rate limited",
    );
    expect(limitedCalls).toBe(1);

    try {
      await failed.transcribe(request);
      throw new Error("expected transcription failure");
    } catch (error) {
      expect((error as Error).message).toBe(
        "Groq transcription request failed",
      );
      expect((error as Error).message).not.toContain(apiKey);
    }
  });
});
