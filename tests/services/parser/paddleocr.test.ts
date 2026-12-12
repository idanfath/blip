import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import {
  PaddleOcrProvider,
  type PaddleOcrDocument,
  type PaddleOcrProviderRequest,
} from "@src/services/parser/index.ts";

const directories: string[] = [];

const pngSignature = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const jpegSignature = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("PaddleOcrProvider", () => {
  test("validates constructor config values strictly", () => {
    expect(
      () => new PaddleOcrProvider({ baseUrl: "http://example.com" }),
    ).toThrow("must use HTTPS");
    expect(
      () =>
        new PaddleOcrProvider({
          baseUrl: "https://user:pass@paddleocr.aistudio-app.com",
        }),
    ).toThrow("must not include credentials");
    expect(
      () =>
        new PaddleOcrProvider({
          baseUrl: "https://paddleocr.aistudio-app.com?foo=bar",
        }),
    ).toThrow("must not include query parameters or a fragment");
    expect(
      () =>
        new PaddleOcrProvider({
          baseUrl: "https://paddleocr.aistudio-app.com#frag",
        }),
    ).toThrow("must not include query parameters or a fragment");
    expect(() => new PaddleOcrProvider({ requestTimeoutMs: 0 })).toThrow(
      "must be a positive number",
    );
  });

  test("submits job, polls without extractProgress, downloads JSONL and images, and rewrites page markdown", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "scan.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const sleepCalls: number[] = [];
    let pollCount = 0;

    const jsonlBody = [
      JSON.stringify({
        result: {
          layoutParsingResults: [
            {
              markdown: {
                text: '![fig](imgs/chart.png)\n<img src="./imgs/chart%20two.jpg" width="46%" data-src="imgs/chart.png" />',
                images: {
                  "imgs/chart.png": "https://bj.bcebos.com/result/p1-chart.png",
                  "imgs/chart two.jpg":
                    "https://bj.bcebos.com/result/p1-chart-two.jpg",
                },
              },
              outputImages: {
                layout: "https://127.0.0.1/ignored-layout.png",
              },
              inputImage: "https://169.254.169.254/ignored-input.png",
            },
            {
              markdown: {
                text: "   ",
              },
            },
          ],
        },
      }),
      JSON.stringify({
        result: {
          layoutParsingResults: [
            {
              markdown: {
                text: "![dup](sub/chart.png)\n<img src=imgs/photo.png>",
                images: {
                  "sub/chart.png": "https://bj.bcebos.com/result/p3-chart.png",
                  "imgs/photo.png": "https://bj.bcebos.com/result/p3-photo.png",
                },
              },
            },
          ],
        },
      }),
    ].join("\n");

    const provider = new PaddleOcrProvider(
      {
        accessToken: "baidu-secret-token",
        requestTimeoutMs: 1000,
        jobTimeoutMs: 5000,
        pollIntervalMs: 25,
      },
      {
        sleep: async (milliseconds) => {
          sleepCalls.push(milliseconds);
        },
        fetchFn: async (input, init) => {
          const url = String(input);
          requests.push({ url, init });

          if (
            url === "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs" &&
            init?.method === "POST"
          ) {
            expect(init.redirect).toBe("error");
            expect(init.headers).toEqual({
              Authorization: "Bearer baidu-secret-token",
            });
            const form = init.body as FormData;
            expect(form).toBeInstanceOf(FormData);
            expect(form.get("model")).toBe("PaddleOCR-VL-1.6");
            expect(form.get("pageRanges")).toBe("1,3");
            expect(JSON.parse(String(form.get("optionalPayload")))).toEqual({
              visualize: false,
              useDocOrientationClassify: true,
              useDocUnwarping: false,
              useChartRecognition: true,
            });
            expect(basename((form.get("file") as File).name)).toBe("scan.pdf");
            return jsonResponse({ code: 0, data: { jobId: "job-123" } });
          }

          if (
            url === "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs/job-123"
          ) {
            expect(init?.redirect).toBe("error");
            expect(init?.headers).toEqual({
              Authorization: "Bearer baidu-secret-token",
            });
            pollCount += 1;
            if (pollCount === 1) {
              return jsonResponse({ code: 0, data: { state: "pending" } });
            }
            if (pollCount === 2) {
              return jsonResponse({ code: 0, data: { state: "running" } });
            }
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: {
                  jsonUrl: "https://bj.bcebos.com/result/output.jsonl?sig=abc",
                },
              },
            });
          }

          if (url === "https://bj.bcebos.com/result/output.jsonl?sig=abc") {
            expect(init?.redirect).toBe("manual");
            expect(init?.headers).toBeUndefined();
            return new Response(null, {
              status: 302,
              headers: { Location: "/redirected/output.jsonl" },
            });
          }

          if (url === "https://bj.bcebos.com/redirected/output.jsonl") {
            expect(init?.redirect).toBe("manual");
            expect(init?.headers).toBeUndefined();
            return new Response(jsonlBody, { status: 200 });
          }

          if (url === "https://bj.bcebos.com/result/p1-chart.png") {
            return new Response(pngSignature, {
              status: 200,
              headers: { "content-type": "application/octet-stream" },
            });
          }

          if (url === "https://bj.bcebos.com/result/p1-chart-two.jpg") {
            return new Response(jpegSignature, {
              status: 200,
              headers: { "content-type": "image/jpeg; charset=utf-8" },
            });
          }

          if (url === "https://bj.bcebos.com/result/p3-chart.png") {
            return new Response(pngSignature, {
              status: 200,
              headers: { "content-type": "image/png" },
            });
          }

          if (url === "https://bj.bcebos.com/result/p3-photo.png") {
            return new Response(pngSignature, {
              status: 200,
              headers: { "content-type": "image/png" },
            });
          }

          throw new Error(`unexpected fetch URL: ${url}`);
        },
      },
    );

    const request: PaddleOcrProviderRequest = {
      inputPath,
      pages: "1,3",
      extractImages: true,
      useDocOrientationClassify: true,
      useDocUnwarping: false,
      useChartRecognition: true,
    };
    const result: PaddleOcrDocument = await provider.parse(request);

    expect(sleepCalls).toEqual([25, 25]);
    expect(result.provider).toBe("paddleocr");
    expect(result.jobId).toBe("job-123");
    expect(result.model).toBe("PaddleOCR-VL-1.6");
    expect(result.pages).toEqual([
      {
        pageNumber: 1,
        markdown:
          '![fig](chart.png)\n<img src="chart_two.jpg" width="46%" data-src="imgs/chart.png" />',
        text: '![fig](chart.png)\n<img src="chart_two.jpg" width="46%" data-src="imgs/chart.png" />',
      },
      {
        pageNumber: 2,
      },
      {
        pageNumber: 3,
        markdown: "![dup](p3_0_chart.png)\n<img src=photo.png>",
        text: "![dup](p3_0_chart.png)\n<img src=photo.png>",
      },
    ]);
    expect(result.markdown).toBe(
      [
        '![fig](chart.png)\n<img src="chart_two.jpg" width="46%" data-src="imgs/chart.png" />',
        "![dup](p3_0_chart.png)\n<img src=photo.png>",
      ].join("\n\n"),
    );
    expect(result.images?.map((image) => image.filename)).toEqual([
      "chart.png",
      "chart_two.jpg",
      "p3_0_chart.png",
      "photo.png",
    ]);
    expect(requests.length).toBe(10);
  });

  test("sets visualize false, omits pageRanges when unset, and skips images when extractImages is false", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "doc.png");
    await Bun.write(inputPath, pngSignature);
    let downloadCalls = 0;

    const provider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input, init) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            const form = init?.body as FormData;
            expect(JSON.parse(String(form.get("optionalPayload")))).toEqual({
              visualize: false,
            });
            expect(form.get("pageRanges")).toBeNull();
            return jsonResponse({ code: 0, data: { jobId: "job-1" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-1")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/out.jsonl" },
              },
            });
          }
          if (url === "https://bj.bcebos.com/out.jsonl") {
            downloadCalls += 1;
            return new Response(
              JSON.stringify({
                result: {
                  layoutParsingResults: [
                    {
                      markdown: {
                        text: "# Hello\n\n![img](http://127.0.0.1/not-downloaded.png)",
                        images: {
                          "ignored.png": "http://127.0.0.1/not-downloaded.png",
                        },
                      },
                    },
                  ],
                },
              }),
              { status: 200 },
            );
          }
          throw new Error(`unexpected fetch URL: ${url}`);
        },
      },
    );

    const result = await provider.parse({ inputPath });
    expect(downloadCalls).toBe(1);
    expect(result.images).toBeUndefined();
    expect(result.pages).toEqual([
      {
        pageNumber: 1,
        markdown: "# Hello\n\n![img](http://127.0.0.1/not-downloaded.png)",
        text: "# Hello\n\n![img](http://127.0.0.1/not-downloaded.png)",
      },
    ]);
  });

  test("maps API error codes before HTTP status and hides tokens, msg, errorMsg, and raw bodies", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "doc.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const secretToken = "super-secret-baidu-token";

    const runWithResponse = async (responseFactory: () => Response) => {
      const provider = new PaddleOcrProvider(
        {
          accessToken: secretToken,
          requestTimeoutMs: 1000,
          jobTimeoutMs: 5000,
        },
        { fetchFn: async () => responseFactory() },
      );
      try {
        await provider.parse({ inputPath });
        throw new Error("expected failure");
      } catch (error) {
        const message = (error as Error).message;
        expect(message).not.toContain(secretToken);
        expect(message).not.toContain("LEAK_MSG");
        expect(message).not.toContain("LEAK_RAW_BODY");
        return message;
      }
    };

    expect(
      await runWithResponse(
        () =>
          new Response(
            JSON.stringify({
              code: 12001,
              msg: `LEAK_MSG ${secretToken}`,
            }),
            { status: 500 },
          ),
      ),
    ).toBe("PaddleOCR daily page quota was exceeded");

    expect(
      await runWithResponse(
        () =>
          new Response(
            JSON.stringify({
              code: 99999,
              msg: "LEAK_MSG",
            }),
            { status: 400 },
          ),
      ),
    ).toBe("PaddleOCR job submission failed (code 99999)");

    expect(
      await runWithResponse(
        () =>
          new Response(`LEAK_RAW_BODY ${secretToken}`, {
            status: 429,
          }),
      ),
    ).toBe("PaddleOCR rate limit or daily page quota was exceeded");

    const failedJobProvider = new PaddleOcrProvider(
      { accessToken: secretToken, requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          if (String(input).endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-fail" } });
          }
          return jsonResponse({
            code: 0,
            data: {
              state: "failed",
              errorMsg: `LEAK_ERROR_MSG ${secretToken}`,
            },
          });
        },
      },
    );

    try {
      await failedJobProvider.parse({ inputPath });
      throw new Error("expected failure");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toBe("PaddleOCR parse job failed");
      expect(message).not.toContain(secretToken);
      expect(message).not.toContain("LEAK_ERROR_MSG");
    }
  });

  test("rejects unsafe job IDs, blocked BOS URLs, redirects, and excessive redirect hops", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "doc.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    for (const badJobId of [
      "../evil",
      "a/b",
      "job id",
      ".",
      "..",
      "job#frag",
    ]) {
      const provider = new PaddleOcrProvider(
        { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
        {
          fetchFn: async () =>
            jsonResponse({ code: 0, data: { jobId: badJobId } }),
        },
      );
      await expect(provider.parse({ inputPath })).rejects.toThrow(
        "invalid job ID",
      );
    }

    for (const badUrl of [
      "http://bj.bcebos.com/out.jsonl",
      "https://localhost/out.jsonl",
      "https://localhost./out.jsonl",
      "https://metadata.google.internal./out.jsonl",
      "https://127.0.0.1/out.jsonl",
      "https://169.254.169.254/latest/meta-data",
      "https://100.64.0.1/out.jsonl",
      "https://[::1]/out.jsonl",
      "https://[::ffff:127.0.0.1]/out.jsonl",
      "https://[::ffff:169.254.169.254]/out.jsonl",
      "https://[64:ff9b::127.0.0.1]/out.jsonl",
      "https://[64:ff9b:1::1]/out.jsonl",
      "https://[fe80::1]/out.jsonl",
      "https://[fe80::1%25eth0]/out.jsonl",
      "https://[fec0::1]/out.jsonl",
      "https://[2001:db8::1]/out.jsonl",
      "https://[100::1]/out.jsonl",
    ]) {
      const provider = new PaddleOcrProvider(
        { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
        {
          fetchFn: async (input) => {
            if (String(input).endsWith("/api/v2/ocr/jobs")) {
              return jsonResponse({ code: 0, data: { jobId: "job-1" } });
            }
            return jsonResponse({
              code: 0,
              data: { state: "done", resultUrl: { jsonUrl: badUrl } },
            });
          },
        },
      );
      await expect(provider.parse({ inputPath })).rejects.toThrow();
    }

    const redirectProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-1" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-1")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/out.jsonl" },
              },
            });
          }
          return new Response(null, {
            status: 302,
            headers: { Location: "http://127.0.0.1/evil" },
          });
        },
      },
    );
    await expect(redirectProvider.parse({ inputPath })).rejects.toThrow(
      "must use HTTPS",
    );

    const hopLimitProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-1" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-1")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/hop-0" },
              },
            });
          }
          return new Response(null, {
            status: 302,
            headers: { Location: "https://bj.bcebos.com/next-hop" },
          });
        },
      },
    );
    await expect(hopLimitProvider.parse({ inputPath })).rejects.toThrow(
      "exceeded the redirect limit",
    );
  });

  test("validates image URLs across all JSONL records before downloading any images", async () => {
    const inputPath = join(await createTempDirectory(), "doc.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const jsonl = ["https://bj.bcebos.com/a.png", "https://[::1]/b.png"]
      .map((url) =>
        JSON.stringify({
          result: {
            layoutParsingResults: [
              { markdown: { text: "page", images: { "img.png": url } } },
            ],
          },
        }),
      )
      .join("\n");
    let downloads = 0;
    const provider = createRawJsonlProvider(jsonl, () => {
      downloads += 1;
      return new Response(pngSignature);
    });

    await expect(
      provider.parse({ inputPath, extractImages: true }),
    ).rejects.toThrow("PaddleOCR embedded image URL must target a public host");
    expect(downloads).toBe(0);
  });

  test("rejects unsafe image keys, mismatched MIME types, excessive page counts, and aborts during sleep", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "doc.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    for (const unsafeKey of [
      "imgs\\evil.png",
      "../evil.png",
      "%2e%2e/evil.png",
      "/abs/evil.png",
      "C:\\evil.png",
      "bad\0.png",
    ]) {
      const provider = createJsonlProvider(inputPath, {
        result: {
          layoutParsingResults: [
            {
              markdown: {
                text: "page",
                images: {
                  [unsafeKey]: "https://bj.bcebos.com/a.png",
                },
              },
            },
          ],
        },
      });
      await expect(
        provider.parse({ inputPath, extractImages: true }),
      ).rejects.toThrow("unsafe embedded image path");
    }

    for (const contentType of [
      "text/html",
      "application/json",
      "image/svg+xml",
      "image/jpeg",
    ]) {
      const provider = createJsonlProvider(
        inputPath,
        {
          result: {
            layoutParsingResults: [
              {
                markdown: {
                  text: "![a](a.png)",
                  images: { "a.png": "https://bj.bcebos.com/a.png" },
                },
              },
            ],
          },
        },
        () =>
          new Response(pngSignature, {
            status: 200,
            headers: { "content-type": contentType },
          }),
      );
      await expect(
        provider.parse({ inputPath, extractImages: true }),
      ).rejects.toThrow();
    }

    const manyPagesJsonl = JSON.stringify({
      result: {
        layoutParsingResults: Array.from({ length: 1001 }, () => ({
          markdown: { text: "page" },
        })),
      },
    });
    const overPageLimit = createRawJsonlProvider(manyPagesJsonl);
    await expect(overPageLimit.parse({ inputPath })).rejects.toThrow(
      "page limit",
    );

    const controller = new AbortController();
    const abortProvider = new PaddleOcrProvider(
      {
        accessToken: "token",
        requestTimeoutMs: 1000,
        jobTimeoutMs: 5000,
        pollIntervalMs: 5000,
      },
      {
        fetchFn: async (input) => {
          if (String(input).endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-abort" } });
          }
          setTimeout(() => controller.abort(), 5);
          return jsonResponse({ code: 0, data: { state: "running" } });
        },
      },
    );
    await expect(
      abortProvider.parse({ inputPath, signal: controller.signal }),
    ).rejects.toThrow("cancelled");
  });

  test("handles same-page and pre-disambiguated filename collisions plus HTML img case and query stripping", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "collisions.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const jsonlText = [
      JSON.stringify({
        result: {
          layoutParsingResults: [
            {
              markdown: {
                text: [
                  "![first](imgs/a/fig.png)",
                  "<img src=imgs/b/fig.png/>",
                  "<img src=imgs/b/fig.png />",
                  '<IMG SRC="imgs/c/p2_0_fig.png?v=1#top" width="50%">',
                ].join("\n"),
                images: {
                  "imgs/a/fig.png": "https://bj.bcebos.com/p1a.png",
                  "imgs/b/fig.png": "https://bj.bcebos.com/p1b.png",
                  "imgs/c/p2_0_fig.png": "https://bj.bcebos.com/p1c.png",
                },
              },
            },
            {
              markdown: {
                text: "![collide](imgs/d/fig.png)",
                images: {
                  "imgs/d/fig.png": "https://bj.bcebos.com/p2a.png",
                },
              },
            },
          ],
        },
      }),
    ].join("\n");

    const provider = createRawJsonlProvider(jsonlText, () => {
      return new Response(pngSignature, {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    });

    const result = await provider.parse({ inputPath, extractImages: true });

    expect(result.images?.map((image) => image.filename)).toEqual([
      "fig.png",
      "p1_1_fig.png",
      "p2_0_fig.png",
      "p2_0_2_fig.png",
    ]);
    expect(result.pages).toEqual([
      {
        pageNumber: 1,
        markdown: [
          "![first](fig.png)",
          "<img src=p1_1_fig.png/>",
          "<img src=p1_1_fig.png />",
          '<IMG SRC="p2_0_fig.png" width="50%">',
        ].join("\n"),
        text: [
          "![first](fig.png)",
          "<img src=p1_1_fig.png/>",
          "<img src=p1_1_fig.png />",
          '<IMG SRC="p2_0_fig.png" width="50%">',
        ].join("\n"),
      },
      {
        pageNumber: 2,
        markdown: "![collide](p2_0_2_fig.png)",
        text: "![collide](p2_0_2_fig.png)",
      },
    ]);
  });

  test("clamps per-image downloads to the remaining total image byte budget", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "huge.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const twentyFiveMiB = new Uint8Array(25 * 1024 * 1024);
    twentyFiveMiB.set(pngSignature);
    const twentyFourMiB = new Uint8Array(24 * 1024 * 1024);
    twentyFourMiB.set(pngSignature);
    const halfMiBChunk = new Uint8Array(512 * 1024);
    halfMiBChunk.set(pngSignature);

    const images: Record<string, string> = {};
    for (let index = 0; index < 10; index += 1) {
      images[`imgs/part_${index}.png`] =
        `https://bj.bcebos.com/part_${index}.png`;
    }
    images["imgs/overflow.png"] = "https://bj.bcebos.com/overflow.png";

    let overflowChunksPulled = 0;
    const provider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 5000, jobTimeoutMs: 30000 },
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-cap" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-cap")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/out.jsonl" },
              },
            });
          }
          if (url === "https://bj.bcebos.com/out.jsonl") {
            return new Response(
              JSON.stringify({
                result: {
                  layoutParsingResults: [
                    { markdown: { text: "pages", images } },
                  ],
                },
              }),
              { status: 200 },
            );
          }
          if (url === "https://bj.bcebos.com/part_9.png") {
            return new Response(twentyFourMiB, {
              status: 200,
              headers: { "content-type": "image/png" },
            });
          }
          if (url === "https://bj.bcebos.com/overflow.png") {
            const stream = new ReadableStream<Uint8Array>(
              {
                pull(controller) {
                  if (overflowChunksPulled >= 6) {
                    controller.close();
                    return;
                  }
                  overflowChunksPulled += 1;
                  controller.enqueue(halfMiBChunk);
                },
              },
              { highWaterMark: 0 },
            );
            return new Response(stream, {
              status: 200,
              headers: { "content-type": "image/png" },
            });
          }
          return new Response(twentyFiveMiB, {
            status: 200,
            headers: { "content-type": "image/png" },
          });
        },
      },
    );

    await expect(
      provider.parse({ inputPath, extractImages: true }),
    ).rejects.toThrow("exceeds the size limit");
    expect(overflowChunksPulled).toBe(3);
  });

  test("rejects missing token, non-boolean flags, HTTP 200 error codes, bad states, and malformed JSONL", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "doc.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const unconfigured = new PaddleOcrProvider({});
    await expect(unconfigured.parse({ inputPath })).rejects.toThrow(
      "access token is not configured",
    );

    const tokenProvider = new PaddleOcrProvider({ accessToken: "token" });
    for (const badOption of [
      { useDocOrientationClassify: "true" },
      { useDocUnwarping: 1 },
      { useChartRecognition: "no" },
    ]) {
      await expect(
        tokenProvider.parse({
          inputPath,
          ...(badOption as unknown as Partial<PaddleOcrProviderRequest>),
        }),
      ).rejects.toThrow("must be a boolean");
    }

    const http200Error = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async () => jsonResponse({ code: 11003, msg: "secret" }, 200),
      },
    );
    await expect(http200Error.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR parse job failed",
    );

    const invalidStateProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          if (String(input).endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-1" } });
          }
          return jsonResponse({ code: 0, data: { state: "unknown" } });
        },
      },
    );
    await expect(invalidStateProvider.parse({ inputPath })).rejects.toThrow(
      "invalid state",
    );

    const missingJsonUrlProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          if (String(input).endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-1" } });
          }
          return jsonResponse({
            code: 0,
            data: { state: "done", resultUrl: {} },
          });
        },
      },
    );
    await expect(missingJsonUrlProvider.parse({ inputPath })).rejects.toThrow(
      "invalid response",
    );

    await expect(
      createRawJsonlProvider("{not-json").parse({ inputPath }),
    ).rejects.toThrow("invalid result JSON");
    await expect(
      createRawJsonlProvider("").parse({ inputPath }),
    ).rejects.toThrow("empty parsing results");
  });

  test("normalizes mid-stream aborts, mid-stream timeouts, deadline timeouts, and individual byte limits", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "stream.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const apiAbortController = new AbortController();
    const controlPlaneAbortProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async () => {
          const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
              apiAbortController.abort();
              controller.error(new DOMException("Aborted", "AbortError"));
            },
          });
          return new Response(stream, { status: 200 });
        },
      },
    );
    await expect(
      controlPlaneAbortProvider.parse({
        inputPath,
        signal: apiAbortController.signal,
      }),
    ).rejects.toThrow("PaddleOCR request was cancelled");

    const bosTimeoutProvider = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-timeout" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-timeout")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/out.jsonl" },
              },
            });
          }
          const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.error(new DOMException("Timed out", "TimeoutError"));
            },
          });
          return new Response(stream, { status: 200 });
        },
      },
    );
    await expect(bosTimeoutProvider.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR result download timed out",
    );

    const deadlineProvider = new PaddleOcrProvider(
      {
        accessToken: "token",
        requestTimeoutMs: 50,
        jobTimeoutMs: 15,
        pollIntervalMs: 1,
      },
      {
        sleep: async () => {
          await Bun.sleep(25);
        },
        fetchFn: async (input) => {
          if (String(input).endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-deadline" } });
          }
          return jsonResponse({ code: 0, data: { state: "running" } });
        },
      },
    );
    await expect(deadlineProvider.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR parse job timed out",
    );

    const oversizeApi = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
      {
        fetchFn: async () =>
          new Response(new Uint8Array(256 * 1024 + 1), { status: 200 }),
      },
    );
    await expect(oversizeApi.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR API response exceeds the size limit",
    );

    const chunk1MiB = new Uint8Array(1024 * 1024);
    const oversizeJsonl = new PaddleOcrProvider(
      { accessToken: "token", requestTimeoutMs: 5000, jobTimeoutMs: 10000 },
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-jsonl-cap" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-jsonl-cap")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/big.jsonl" },
              },
            });
          }
          let chunks = 0;
          const stream = new ReadableStream<Uint8Array>(
            {
              pull(controller) {
                chunks += 1;
                if (chunks > 65) {
                  controller.close();
                  return;
                }
                controller.enqueue(chunk1MiB);
              },
            },
            { highWaterMark: 0 },
          );
          return new Response(stream, { status: 200 });
        },
      },
    );
    await expect(oversizeJsonl.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR result download exceeds the size limit",
    );

    let imgChunks = 0;
    const oversizeSingleImage = createJsonlProvider(
      inputPath,
      {
        result: {
          layoutParsingResults: [
            {
              markdown: {
                text: "![big](big.png)",
                images: { "big.png": "https://bj.bcebos.com/big.png" },
              },
            },
          ],
        },
      },
      () => {
        const stream = new ReadableStream<Uint8Array>(
          {
            pull(controller) {
              imgChunks += 1;
              if (imgChunks > 26) {
                controller.close();
                return;
              }
              controller.enqueue(chunk1MiB);
            },
          },
          { highWaterMark: 0 },
        );
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      },
    );
    await expect(
      oversizeSingleImage.parse({ inputPath, extractImages: true }),
    ).rejects.toThrow(
      "PaddleOCR embedded image download exceeds the size limit",
    );
  });

  test("bounds uploads and BOS downloads by jobTimeoutMs rather than requestTimeoutMs while polling still uses requestTimeoutMs", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "slow-upload.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");

    const allowSlowTransfer = new PaddleOcrProvider(
      {
        accessToken: "token",
        requestTimeoutMs: 25,
        jobTimeoutMs: 500,
        pollIntervalMs: 1,
      },
      {
        sleep: async () => {},
        fetchFn: async (input, init) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            await Bun.sleep(60);
            expect(init?.signal?.aborted).toBe(false);
            return jsonResponse({ code: 0, data: { jobId: "job-slow" } });
          }
          if (url.endsWith("/api/v2/ocr/jobs/job-slow")) {
            return jsonResponse({
              code: 0,
              data: {
                state: "done",
                resultUrl: { jsonUrl: "https://bj.bcebos.com/slow.jsonl" },
              },
            });
          }
          await Bun.sleep(60);
          expect(init?.signal?.aborted).toBe(false);
          return new Response(
            JSON.stringify({
              result: {
                layoutParsingResults: [{ markdown: { text: "ok" } }],
              },
            }),
            { status: 200 },
          );
        },
      },
    );

    const parsed = await allowSlowTransfer.parse({ inputPath });
    expect(parsed.markdown).toBe("ok");

    const stalledPoll = new PaddleOcrProvider(
      {
        accessToken: "token",
        requestTimeoutMs: 25,
        jobTimeoutMs: 500,
        pollIntervalMs: 1,
      },
      {
        sleep: async () => {},
        fetchFn: async (input, init) => {
          const url = String(input);
          if (url.endsWith("/api/v2/ocr/jobs")) {
            return jsonResponse({ code: 0, data: { jobId: "job-poll-hang" } });
          }
          await Bun.sleep(60);
          if (init?.signal?.aborted) {
            throw init.signal.reason;
          }
          return jsonResponse({ code: 0, data: { state: "running" } });
        },
      },
    );

    await expect(stalledPoll.parse({ inputPath })).rejects.toThrow(
      "PaddleOCR job polling timed out",
    );
  });
});

function createJsonlProvider(
  _inputPath: string,
  jsonlRecord: unknown,
  imageResponseFactory: () => Response = () =>
    new Response(pngSignature, {
      status: 200,
      headers: { "content-type": "image/png" },
    }),
): PaddleOcrProvider {
  return createRawJsonlProvider(
    JSON.stringify(jsonlRecord),
    imageResponseFactory,
  );
}

function createRawJsonlProvider(
  jsonlText: string,
  imageResponseFactory?: () => Response,
): PaddleOcrProvider {
  return new PaddleOcrProvider(
    { accessToken: "token", requestTimeoutMs: 1000, jobTimeoutMs: 5000 },
    {
      fetchFn: async (input) => {
        const url = String(input);
        if (url.endsWith("/api/v2/ocr/jobs")) {
          return jsonResponse({ code: 0, data: { jobId: "job-1" } });
        }
        if (url.endsWith("/api/v2/ocr/jobs/job-1")) {
          return jsonResponse({
            code: 0,
            data: {
              state: "done",
              resultUrl: { jsonUrl: "https://bj.bcebos.com/out.jsonl" },
            },
          });
        }
        if (url === "https://bj.bcebos.com/out.jsonl") {
          return new Response(jsonlText, { status: 200 });
        }
        if (imageResponseFactory) {
          return imageResponseFactory();
        }
        throw new Error(`unexpected URL: ${url}`);
      },
    },
  );
}

async function createTempDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-paddleocr-test-"));
  directories.push(path);
  return path;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
