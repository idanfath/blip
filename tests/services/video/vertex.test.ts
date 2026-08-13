import { describe, expect, test } from "bun:test";

import { VertexVideoProvider } from "@src/services/video/index.ts";

const mp4 = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00,
  0x00, 0x02, 0x00,
]);

describe("VertexVideoProvider", () => {
  test("creates, polls, downloads, validates, and writes a Veo video", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const responses = [
      new Response(
        JSON.stringify({ id: "operation-123:vertex", status: "in_progress" }),
        { status: 200 },
      ),
      new Response(
        JSON.stringify({ id: "operation-123:vertex", status: "completed" }),
        { status: 200 },
      ),
      new Response(mp4, {
        status: 200,
        headers: { "content-type": "video/mp4" },
      }),
    ];
    const fetchFn = async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      requests.push({ url: String(input), init });
      const response = responses.shift();
      if (!response) throw new Error("unexpected request");
      return response;
    };
    let written: { path: string; bytes: Uint8Array } | undefined;
    const provider = new VertexVideoProvider(
      {
        apiKey: "test-key",
        baseUrl: "https://example.com/v1",
        defaultModel: "vertex/veo-3.1-fast",
        timeoutMs: 60_000,
      },
      fetchFn,
      async (path, contents) => {
        written = { path, bytes: contents as Uint8Array };
      },
      async () => {},
    );

    const result = await provider.generate({
      prompt: " Vertical city timelapse ",
      model: "vertex/veo-3.1-lite",
      seconds: 8,
      aspectRatio: "9:16",
      outputPath: "generated.mp4",
    });

    expect(requests.map(({ url }) => url)).toEqual([
      "https://example.com/v1/videos",
      "https://example.com/v1/videos/operation-123:vertex",
      "https://example.com/v1/videos/operation-123:vertex/content",
    ]);
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      model: "vertex/veo-3.1-lite",
      prompt: "Vertical city timelapse",
      seconds: "8",
      size: "720x1280",
    });
    expect(result).toMatchObject({
      provider: "vertex",
      model: "vertex/veo-3.1-lite",
      prompt: "Vertical city timelapse",
      seconds: 8,
      aspectRatio: "9:16",
      contentType: "video/mp4",
    });
    expect(result.video.type).toBe("video/mp4");
    expect(written?.path).toEndWith("generated.mp4");
    expect(written?.bytes).toEqual(mp4);
  });

  test("rejects unsafe output and malformed generated video", async () => {
    const provider = new VertexVideoProvider(
      {
        apiKey: "test-key",
        baseUrl: "https://example.com/v1",
        defaultModel: "vertex/veo-3.1-fast",
        timeoutMs: 60_000,
      },
      async (input) => {
        const url = String(input);
        if (url.endsWith("/content")) {
          return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
        }
        return new Response(
          JSON.stringify({ id: "operation-123:vertex", status: "completed" }),
          { status: 200 },
        );
      },
      async () => {},
      async () => {},
    );

    await expect(
      provider.generate({ prompt: "clip", outputPath: "clip.webm" }),
    ).rejects.toThrow(".mp4 extension");
    await expect(provider.generate({ prompt: "clip" })).rejects.toThrow(
      "invalid MP4 data",
    );
  });
});
