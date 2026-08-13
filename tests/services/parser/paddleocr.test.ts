import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";

import { PaddleOcrProvider } from "@src/services/parser/index.ts";

async function fixture(): Promise<string> {
  const directory = await mkdtemp("/tmp/blip-paddleocr-");
  const path = join(directory, "scan.pdf");
  await Bun.write(path, "%PDF-1.7\nfixture\n%%EOF\n");
  return path;
}

function json(value: unknown): Response {
  return Response.json(value);
}

describe("PaddleOcrProvider", () => {
  test("submits a selected document model and normalizes Markdown images", async () => {
    const inputPath = await fixture();
    const requests: { url: string; init?: RequestInit }[] = [];
    let call = 0;
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const jsonl = `${JSON.stringify({
      result: {
        layoutParsingResults: [
          {
            markdown: {
              text: "# Scan\n\n![figure](imgs/chart.png)",
              images: { "imgs/chart.png": "https://files.example/chart.png" },
            },
          },
        ],
      },
    })}\n`;
    const provider = new PaddleOcrProvider(
      {
        accessToken: "secret-token",
        requestTimeoutMs: 1000,
        jobTimeoutMs: 5000,
        pollIntervalMs: 1,
      },
      {
        sleep: async () => {},
        fetchFn: async (input, init) => {
          requests.push({ url: String(input), init });
          switch (call++) {
            case 0:
              return json({ code: 0, data: { jobId: "job-1" } });
            case 1:
              return json({ code: 0, data: { state: "running" } });
            case 2:
              return json({
                code: 0,
                data: {
                  state: "done",
                  resultUrl: { jsonUrl: "https://files.example/result.jsonl" },
                },
              });
            case 3:
              return new Response(jsonl);
            default:
              return new Response(png, {
                headers: { "content-type": "image/png" },
              });
          }
        },
      },
    );

    const parsed = await provider.parse({
      inputPath,
      model: "PP-StructureV3",
      pages: "2",
      extractImages: true,
    });

    const form = requests[0]?.init?.body;
    expect(form).toBeInstanceOf(FormData);
    expect((form as FormData).get("model")).toBe("PP-StructureV3");
    expect((form as FormData).get("pageRanges")).toBe("2");
    expect(
      JSON.parse(String((form as FormData).get("optionalPayload"))),
    ).toMatchObject({
      returnMarkdownImages: true,
      visualize: false,
    });
    expect(new Headers(requests[0]?.init?.headers).get("authorization")).toBe(
      "Bearer secret-token",
    );
    expect(parsed).toMatchObject({
      provider: "paddleocr",
      jobId: "job-1",
      model: "PP-StructureV3",
      pages: [
        {
          pageNumber: 2,
          markdown: "# Scan\n\n![figure](page-2-image-1.png)",
        },
      ],
      images: [
        {
          index: 0,
          filename: "page-2-image-1.png",
          contentType: "image/png",
          sizeBytes: 8,
        },
      ],
    });
  });

  test("supports PP-OCRv5 and normalizes recognized text", async () => {
    const inputPath = await fixture();
    let call = 0;
    const provider = new PaddleOcrProvider(
      { accessToken: "token", pollIntervalMs: 1 },
      {
        fetchFn: async () => {
          switch (call++) {
            case 0:
              return json({ code: 0, data: { jobId: "ocr-job" } });
            case 1:
              return json({
                code: 0,
                data: {
                  state: "done",
                  resultUrl: { jsonUrl: "https://files.example/ocr.jsonl" },
                },
              });
            default:
              return new Response(
                `${JSON.stringify({
                  result: {
                    ocrResults: [
                      { prunedResult: { rec_texts: ["Line one", "Line two"] } },
                    ],
                  },
                })}\n`,
              );
          }
        },
      },
    );

    const parsed = await provider.parse({ inputPath, model: "PP-OCRv5" });
    expect(parsed.model).toBe("PP-OCRv5");
    expect(parsed.text).toBe("Line one\nLine two");
    expect(parsed.pages[0]?.items).toEqual([
      { type: "text", text: "Line one" },
      { type: "text", text: "Line two" },
    ]);
  });

  test("validates model capabilities and redacts provider responses", async () => {
    const inputPath = await fixture();
    const provider = new PaddleOcrProvider(
      { accessToken: "private-token" },
      {
        fetchFn: async () =>
          new Response("private-token internal details", { status: 401 }),
      },
    );

    await expect(
      provider.parse({ inputPath, model: "PP-OCRv5", extractImages: true }),
    ).rejects.toThrow("does not extract embedded images");

    let message = "";
    try {
      await provider.parse({ inputPath, model: "PaddleOCR-VL" });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("status 401");
    expect(message).not.toContain("private-token");
    expect(message).not.toContain("internal details");
  });

  test("reports numeric provider errors without exposing response details", async () => {
    const inputPath = await fixture();
    const provider = new PaddleOcrProvider(
      { accessToken: "private-token" },
      {
        fetchFn: async () =>
          Response.json(
            { code: 10010, msg: "private queue detail" },
            { status: 400 },
          ),
      },
    );

    let message = "";
    try {
      await provider.parse({ inputPath });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("status 400 and code 10010");
    expect(message).not.toContain("private queue detail");
    expect(message).not.toContain("private-token");
  });

  test("honors caller cancellation before network access", async () => {
    const inputPath = await fixture();
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    const provider = new PaddleOcrProvider(
      { accessToken: "token" },
      {
        fetchFn: async () => {
          calls += 1;
          return json({});
        },
      },
    );

    await expect(
      provider.parse({ inputPath, signal: controller.signal }),
    ).rejects.toThrow("aborted");
    expect(calls).toBe(0);
  });
});
