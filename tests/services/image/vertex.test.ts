import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  defaultImageConfig,
  maxImageInputs,
  VertexImageProvider,
} from "@src/services/image/index.ts";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z4L8AAAAASUVORK5CYII=";

describe("VertexImageProvider", () => {
  test("generates one PNG through Bifrost and writes it", async () => {
    let invocation:
      | {
          input: string;
          method?: string;
          authorization?: string;
          contentType?: string;
          body?: string;
        }
      | undefined;
    let written:
      | {
          path: string;
          contents: Uint8Array;
          overwrite?: boolean;
        }
      | undefined;
    const provider = new VertexImageProvider(
      {
        ...defaultImageConfig.vertex,
        apiKey: "bifrost-secret",
      },
      async (input, init) => {
        const headers = new Headers(init?.headers);
        invocation = {
          input: input.toString(),
          method: init?.method,
          authorization: headers.get("authorization") ?? undefined,
          contentType: headers.get("content-type") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          model: "gemini-3.1-flash-image",
          aspect_ratio: "16:9",
          output_format: "png",
          data: [{ b64_json: PNG_BASE64, index: 0 }],
        });
      },
      async (path, contents, options) => {
        written = {
          path,
          contents:
            typeof contents === "string"
              ? new TextEncoder().encode(contents)
              : contents,
          overwrite: options?.overwrite,
        };
      },
    );

    const result = await provider.generate({
      prompt: " a small red cabin ",
      aspectRatio: "16:9",
      outputPath: "storage/images/cabin.png",
      overwrite: true,
    });

    expect(invocation).toEqual({
      input: "https://llm.notpa.id/v1/images/generations",
      method: "POST",
      authorization: "Bearer bifrost-secret",
      contentType: "application/json",
      body: JSON.stringify({
        model: "vertex/gemini-3.1-flash-image",
        prompt: "a small red cabin",
        response_format: "b64_json",
        aspect_ratio: "16:9",
      }),
    });
    expect(result).toMatchObject({
      provider: "vertex",
      model: "vertex/gemini-3.1-flash-image",
      prompt: "a small red cabin",
      aspectRatio: "16:9",
      inputImageCount: 0,
      contentType: "image/png",
      outputPath: resolve("storage/images/cabin.png"),
    });
    expect(result.image.type).toBe("image/png");
    expect(result.image.size).toBe(Uint8Array.fromBase64(PNG_BASE64).length);
    expect(written).toEqual({
      path: resolve("storage/images/cabin.png"),
      contents: Uint8Array.fromBase64(PNG_BASE64),
      overwrite: true,
    });
  });

  test("uses multipart generation for multiple reference images", async () => {
    let invocation:
      | {
          input: string;
          method?: string;
          authorization?: string;
          contentType?: string;
          fields: Array<
            [string, string | { name: string; type: string; size: number }]
          >;
        }
      | undefined;
    const provider = new VertexImageProvider(
      { ...defaultImageConfig.vertex, apiKey: "bifrost-secret" },
      async (input, init) => {
        const headers = new Headers(init?.headers);
        const body = init?.body;

        if (!(body instanceof FormData)) {
          throw new Error("expected multipart body");
        }

        invocation = {
          input: input.toString(),
          method: init?.method,
          authorization: headers.get("authorization") ?? undefined,
          contentType: headers.get("content-type") ?? undefined,
          fields: [...body.entries()].map(([name, value]) => {
            if (typeof value === "string") {
              return [name, value];
            }

            const file = value as unknown as File;
            return [
              name,
              { name: file.name, type: file.type, size: file.size },
            ];
          }),
        };

        return Response.json({
          model: "gemini-3.1-flash-image",
          output_format: "png",
          data: [{ b64_json: PNG_BASE64, index: 0 }],
        });
      },
    );

    const result = await provider.generate({
      prompt: "combine both references",
      images: [
        {
          content: new Blob([Uint8Array.of(1)], { type: "image/png" }),
          fileName: "subject.png",
        },
        {
          content: new Blob([Uint8Array.of(2)], { type: "image/jpeg" }),
          fileName: "setting.jpg",
        },
      ],
    });

    expect(invocation).toEqual({
      input: "https://llm.notpa.id/v1/images/edits",
      method: "POST",
      authorization: "Bearer bifrost-secret",
      contentType: undefined,
      fields: [
        ["model", "vertex/gemini-3.1-flash-image"],
        ["prompt", "combine both references"],
        ["image[]", { name: "subject.png", type: "image/png", size: 1 }],
        ["image[]", { name: "setting.jpg", type: "image/jpeg", size: 1 }],
        ["response_format", "b64_json"],
        ["output_format", "png"],
      ],
    });
    expect(result.inputImageCount).toBe(2);
    expect(result.aspectRatio).toBeUndefined();
  });

  test("validates configuration and requests before fetching", async () => {
    let fetched = false;
    const unconfigured = new VertexImageProvider(
      defaultImageConfig.vertex,
      async () => {
        fetched = true;
        return Response.json({});
      },
    );

    await expect(unconfigured.generate({ prompt: "hello" })).rejects.toThrow(
      "Bifrost API key is not configured",
    );
    expect(fetched).toBe(false);

    const configured = new VertexImageProvider(
      { ...defaultImageConfig.vertex, apiKey: "secret" },
      async () => {
        fetched = true;
        return Response.json({});
      },
    );

    await expect(configured.generate({ prompt: " " })).rejects.toBeInstanceOf(
      TypeError,
    );
    await expect(
      configured.generate({
        prompt: "hello",
        model: "vertex/unknown" as never,
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      configured.generate({
        prompt: "hello",
        aspectRatio: "10:7" as never,
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      configured.generate({
        prompt: "hello",
        aspectRatio: "1:1",
        images: [
          {
            content: new Blob([Uint8Array.of(1)], { type: "image/png" }),
            fileName: "reference.png",
          },
        ],
      }),
    ).rejects.toThrow("image aspect ratio is not supported with input images");
    await expect(
      configured.generate({
        prompt: "hello",
        images: [
          {
            content: new Blob([Uint8Array.of(1)], { type: "image/png" }),
            fileName: "reference.gif",
          },
        ],
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      configured.generate({
        prompt: "hello",
        images: Array.from({ length: maxImageInputs + 1 }, (_, index) => ({
          content: new Blob([Uint8Array.of(index)], { type: "image/png" }),
          fileName: `reference-${index}.png`,
        })),
      }),
    ).rejects.toThrow(`at most ${maxImageInputs} input images`);
    await expect(
      configured.generate({ prompt: "hello", overwrite: true }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      configured.generate({ prompt: "hello", outputPath: "image.jpg" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(fetched).toBe(false);
  });

  test("maps failures without exposing credentials or response bodies", async () => {
    const apiKey = "private-bifrost-key";
    const failing = new VertexImageProvider(
      { ...defaultImageConfig.vertex, apiKey },
      async () => {
        throw new Error(apiKey);
      },
    );

    try {
      await failing.generate({ prompt: "hello" });
      throw new Error("expected generation to fail");
    } catch (error) {
      expect((error as Error).message).toBe(
        "Vertex image generation request failed",
      );
      expect((error as Error).message).not.toContain(apiKey);
    }

    const statusFailure = new VertexImageProvider(
      { ...defaultImageConfig.vertex, apiKey: "secret" },
      async () => new Response("private response", { status: 500 }),
    );
    await expect(statusFailure.generate({ prompt: "hello" })).rejects.toThrow(
      "Vertex image generation failed with status 500",
    );

    const malformed = new VertexImageProvider(
      { ...defaultImageConfig.vertex, apiKey: "secret" },
      async () =>
        Response.json({
          output_format: "png",
          data: [{ b64_json: "aGVsbG8=", index: 0 }],
        }),
    );
    await expect(malformed.generate({ prompt: "hello" })).rejects.toThrow(
      "Vertex image generation returned invalid PNG data",
    );
  });
});
