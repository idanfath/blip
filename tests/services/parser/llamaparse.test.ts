import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  LlamaParseProvider,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
} from "@src/services/parser/index.ts";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("LlamaParseProvider", () => {
  test("uploads, polls, and normalizes structured parse results", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const requests: { url: string; init?: RequestInit }[] = [];
    let call = 0;
    const provider = new LlamaParseProvider(
      {
        apiKey: "secret-key",
        requestTimeoutMs: 1000,
        jobTimeoutMs: 5000,
        pollIntervalMs: 1,
      },
      {
        sleep: async () => {},
        fetchFn: async (input, init) => {
          requests.push({ url: String(input), init });
          const current = call++;

          if (current === 0) {
            if (!(init?.body instanceof FormData))
              throw new Error("expected a multipart upload");
            expect(init.body.get("purpose")).toBe("parse");
            return jsonResponse({ id: "dfl-file", project_id: "project" });
          }

          if (current === 1) {
            expect(JSON.parse(String(init?.body))).toEqual({
              file_id: "dfl-file",
              tier: "agentic",
              version: "latest",
              client_name: "blip",
              page_ranges: { target_pages: "1,3" },
              agentic_options: { custom_prompt: "Preserve headings" },
            });
            return jsonResponse({
              id: "pjb-job",
              project_id: "project",
              status: "PENDING",
            });
          }

          if (current === 2) {
            return jsonResponse({
              job: {
                id: "pjb-job",
                project_id: "project",
                status: "RUNNING",
              },
            });
          }

          return jsonResponse({
            job: {
              id: "pjb-job",
              project_id: "project",
              status: "COMPLETED",
              tier: "agentic",
              version: "2026-07-15",
            },
            markdown: {
              pages: [
                { page_number: 1, success: true, markdown: "# Report" },
                { page_number: 3, success: true, markdown: "| A | B |" },
              ],
            },
            text: {
              pages: [
                { page_number: 1, text: "Report" },
                { page_number: 3, text: "A B" },
              ],
            },
            items: {
              pages: [
                {
                  page_number: 1,
                  success: true,
                  page_width: 612,
                  page_height: 792,
                  items: [
                    {
                      type: "heading",
                      level: 1,
                      value: "Report",
                      md: "# Report",
                      bbox: [
                        {
                          x: 10,
                          y: 20,
                          w: 100,
                          h: 30,
                          confidence: 0.98,
                        },
                      ],
                    },
                  ],
                },
                {
                  page_number: 3,
                  success: true,
                  page_width: 612,
                  page_height: 792,
                  items: [
                    {
                      type: "table",
                      md: "| A | B |",
                      rows: [
                        ["A", "B"],
                        [1, 2],
                      ],
                      csv: "A,B\n1,2",
                      html: "<table></table>",
                    },
                  ],
                },
              ],
            },
            metadata: {
              pages: [
                {
                  page_number: 1,
                  printed_page_number: "i",
                  confidence: 0.95,
                  original_orientation_angle: 0,
                },
              ],
            },
          });
        },
      },
    );

    const request: LlamaParseProviderRequest = {
      inputPath,
      tier: "agentic",
      pages: "1,3",
      prompt: "Preserve headings",
    };
    const result: LlamaParseDocument = await provider.parse(request);

    expect(result).toMatchObject({
      provider: "llamaparse",
      inputPath,
      jobId: "pjb-job",
      tier: "agentic",
      version: "2026-07-15",
      markdown: "# Report\n\n| A | B |",
      text: "Report\n\nA B",
    });
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0]).toMatchObject({
      pageNumber: 1,
      width: 612,
      height: 792,
      printedPageNumber: "i",
      confidence: 0.95,
      items: [
        {
          type: "heading",
          headingLevel: 1,
          text: "Report",
          markdown: "# Report",
          boundingBoxes: [
            { x: 10, y: 20, width: 100, height: 30, confidence: 0.98 },
          ],
        },
      ],
    });
    expect(result.pages[1]?.items?.[0]).toMatchObject({
      type: "table",
      rows: [
        ["A", "B"],
        [1, 2],
      ],
    });
    expect(requests[0]?.url).toEndWith("/api/v1/beta/files");
    expect(requests[1]?.url).toEndWith("/api/v2/parse");
    expect(requests[2]?.url).toContain("expand=markdown");
    expect(requests[2]?.url).toContain("expand=items");
    expect(new Headers(requests[0]?.init?.headers).get("authorization")).toBe(
      "Bearer secret-key",
    );
  });

  test("merges sparse pages and preserves the first parsing error", async () => {
    const inputPath = join(await createTempDirectory(), "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const responses = [
      { id: "file" },
      { id: "job" },
      {
        job: { status: "COMPLETED", tier: "future", version: " " },
        markdown: {
          pages: [
            { page_number: 3, success: false },
            { page_number: 2, markdown: " # Title " },
          ],
        },
        text: {
          pages: [
            { page_number: 3, text: " body " },
            { page_number: 1, text: " " },
          ],
        },
        items: {
          pages: [
            { page_number: 3, success: false },
            {
              page_number: 2,
              items: [
                {
                  type: "list",
                  ordered: false,
                  items: [null, { type: "formula", value: " x " }],
                },
              ],
            },
          ],
        },
        metadata: { pages: [{ page_number: 1, confidence: 0 }] },
      },
    ];
    const provider = new LlamaParseProvider(
      { apiKey: "test" },
      { fetchFn: async () => jsonResponse(responses.shift()) },
    );

    const result = await provider.parse({
      inputPath,
      tier: "agentic",
      version: "latest",
    });

    expect(result.tier).toBe("agentic");
    expect(result.version).toBe("latest");
    expect(result.markdown).toBe("# Title");
    expect(result.text).toBe("\n\nbody");
    expect(result.pages).toEqual([
      { pageNumber: 1, text: "", confidence: 0 },
      {
        pageNumber: 2,
        markdown: "# Title",
        items: [
          {
            type: "list",
            ordered: false,
            items: [{ type: "unknown", sourceType: "formula", text: "x" }],
          },
        ],
      },
      { pageNumber: 3, text: "body", error: "markdown parsing failed" },
    ]);
  });

  test("rejects invalid input options before remote parsing", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    let calls = 0;
    const provider = new LlamaParseProvider(
      { apiKey: "secret-key" },
      {
        fetchFn: async () => {
          calls += 1;
          return jsonResponse({});
        },
      },
    );

    await expect(provider.parse({ inputPath, pages: "3-1" })).rejects.toThrow(
      "positive ascending ranges",
    );
    await expect(
      provider.parse({ inputPath, tier: "fast", prompt: "custom" }),
    ).rejects.toThrow("requires a non-fast tier");
    await expect(
      provider.parse({ inputPath, tier: "fast", extractImages: true }),
    ).rejects.toThrow("image extraction requires a non-fast tier");
    expect(calls).toBe(0);
  });

  test("requests, validates, and downloads embedded images", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const requests: string[] = [];
    let call = 0;
    const provider = new LlamaParseProvider(
      {
        apiKey: "secret-key",
        requestTimeoutMs: 1000,
        jobTimeoutMs: 5000,
      },
      {
        fetchFn: async (input, init) => {
          requests.push(String(input));
          const current = call++;

          if (current === 0) {
            return jsonResponse({ id: "dfl-file" });
          }

          if (current === 1) {
            expect(JSON.parse(String(init?.body))).toMatchObject({
              tier: "agentic",
              output_options: { images_to_save: ["embedded"] },
            });
            return jsonResponse({ id: "pjb-job" });
          }

          if (current === 2) {
            return jsonResponse({
              job: {
                id: "pjb-job",
                status: "COMPLETED",
                tier: "agentic",
                version: "latest",
              },
              markdown: {
                pages: [
                  {
                    page_number: 1,
                    success: true,
                    markdown: "![chart](chart.png)",
                  },
                ],
              },
              images_content_metadata: {
                images: [
                  {
                    index: 0,
                    filename: "chart.png",
                    content_type: "image/png",
                    size_bytes: null,
                    presigned_url: "https://files.example/chart.png",
                  },
                ],
              },
            });
          }

          return new Response(imageBytes, {
            headers: {
              "content-length": String(imageBytes.byteLength),
              "content-type": "application/octet-stream",
            },
          });
        },
      },
    );

    const result = await provider.parse({ inputPath, extractImages: true });

    expect(requests[2]).toContain("expand=images_content_metadata");
    expect(requests[3]).toBe("https://files.example/chart.png");
    expect(result.images).toHaveLength(1);
    const image = result.images?.[0];
    expect(image).toMatchObject({
      index: 0,
      filename: "chart.png",
      contentType: "image/png",
      sizeBytes: imageBytes.byteLength,
    });

    if (!image) {
      throw new Error("expected one parsed image");
    }

    expect(new Uint8Array(await image.image.arrayBuffer())).toEqual(imageBytes);
  });

  test("does not expose provider response bodies in errors", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nfixture\n%%EOF\n");
    const provider = new LlamaParseProvider(
      { apiKey: "secret-key" },
      {
        fetchFn: async () =>
          new Response("private provider details secret-key", { status: 401 }),
      },
    );

    let message = "";
    try {
      await provider.parse({ inputPath });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("status 401");
    expect(message).not.toContain("private provider details");
    expect(message).not.toContain("secret-key");
  });
});

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-llamaparse-test-"));
  directories.push(directory);
  return directory;
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
