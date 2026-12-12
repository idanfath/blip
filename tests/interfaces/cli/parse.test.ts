import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

import {
  formatParseResult,
  writeParseOutput,
  runParse,
  parseParseCommand,
} from "@src/interfaces/cli/commands/parse.ts";
import type { ParsedDocument } from "@src/services/parser/index.ts";

describe("parse command", () => {
  test("parses provider, tier, pages, prompt, format, and output", () => {
    expect(
      parseParseCommand([
        "report.pdf",
        "--provider",
        "llamaparse",
        "--tier",
        "agentic",
        "--version",
        "2026-07-15",
        "--pages",
        "1,3,5-8",
        "--prompt",
        "Preserve headings",
        "--format",
        "json",
        "--out",
        "report.json",
        "--images",
        "report-images",
        "--force",
      ]),
    ).toEqual({
      inputPath: "report.pdf",
      provider: "llamaparse",
      tier: "agentic",
      version: "2026-07-15",
      pages: "1,3,5-8",
      prompt: "Preserve headings",
      useDocOrientationClassify: undefined,
      useDocUnwarping: undefined,
      useChartRecognition: undefined,
      format: "json",
      outputPath: "report.json",
      imageOutputDir: "report-images",
      overwrite: true,
    });
  });

  test("defaults to markdown without forcing provider or tier", () => {
    expect(parseParseCommand(["report.pdf"])).toEqual({
      inputPath: "report.pdf",
      provider: undefined,
      format: "markdown",
      pages: undefined,
      tier: undefined,
      version: undefined,
      prompt: undefined,
      useDocOrientationClassify: undefined,
      useDocUnwarping: undefined,
      useChartRecognition: undefined,
      outputPath: undefined,
      imageOutputDir: undefined,
      overwrite: false,
    });
  });

  test("parses MarkItDown and PaddleOCR selections", () => {
    expect(
      parseParseCommand(["report.docx", "--provider", "markitdown"]),
    ).toMatchObject({ provider: "markitdown" });
    expect(
      parseParseCommand([
        "scan.pdf",
        "--provider",
        "paddleocr",
        "--orientation-classify",
        "--unwarp",
        "--chart-recognition",
        "--pages",
        "1-2",
        "--out",
        "scan.md",
        "--images",
        "scan-images",
      ]),
    ).toMatchObject({
      provider: "paddleocr",
      useDocOrientationClassify: true,
      useDocUnwarping: true,
      useChartRecognition: true,
      pages: "1-2",
      outputPath: "scan.md",
      imageOutputDir: "scan-images",
    });
  });

  test("accepts common options without explicit provider selection", () => {
    expect(
      parseParseCommand([
        "report.pdf",
        "--pages",
        "1-3",
        "--format",
        "json",
        "--out",
        "report.json",
        "--images",
        "report-images",
      ]),
    ).toMatchObject({
      provider: undefined,
      pages: "1-3",
      format: "json",
      imageOutputDir: "report-images",
    });
  });

  test("validates final provider and output selections after reading flags", () => {
    expect(
      parseParseCommand([
        "report.pdf",
        "--unwarp",
        "--pages",
        " 2-4 ",
        "--provider",
        "paddleocr",
        "--force",
        "--out",
        " report.json ",
        "--format",
        "json",
      ]),
    ).toMatchObject({
      useDocUnwarping: true,
      pages: "2-4",
      provider: "paddleocr",
      overwrite: true,
      outputPath: " report.json ",
      format: "json",
    });
    expect(() => parseParseCommand(["report.pdf", "--invalid"])).toThrow(
      "unknown parse option: --invalid",
    );
    expect(() =>
      parseParseCommand(["report.pdf", "--tier", "--force"]),
    ).toThrow("--tier requires a value");
  });

  test("rejects invalid and unsafe options", () => {
    expect(() => parseParseCommand([])).toThrow("requires an input file");
    expect(() =>
      parseParseCommand(["report.pdf", "--provider", "other"]),
    ).toThrow("unknown parser provider");
    expect(() => parseParseCommand(["report.pdf", "--unwarp"])).toThrow(
      "require --provider paddleocr",
    );
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--provider",
        "llamaparse",
        "--orientation-classify",
      ]),
    ).toThrow("require --provider paddleocr");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--provider",
        "llamaparse",
        "--chart-recognition",
      ]),
    ).toThrow("require --provider paddleocr");
    expect(() =>
      parseParseCommand(["report.pdf", "--tier", "premium"]),
    ).toThrow("--tier must be one of");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--provider",
        "llamaparse",
        "--tier",
        "fast",
        "--prompt",
        "custom",
      ]),
    ).toThrow("requires a non-fast");
    expect(() =>
      parseParseCommand(["report.pdf", "--tier", "agentic"]),
    ).toThrow("require --provider llamaparse");
    expect(() =>
      parseParseCommand(["report.pdf", "--version", "latest"]),
    ).toThrow("require --provider llamaparse");
    expect(() =>
      parseParseCommand(["report.pdf", "--prompt", "custom"]),
    ).toThrow("require --provider llamaparse");
    expect(() =>
      parseParseCommand(["report.pdf", "--model", "unknown"]),
    ).toThrow("unknown parse option: --model");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--provider",
        "markitdown",
        "--pages",
        "1",
      ]),
    ).toThrow("does not support --pages or --images");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--format",
        "json",
        "--out",
        "report.md",
      ]),
    ).toThrow("must use .json");
    expect(() => parseParseCommand(["report.pdf", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() =>
      parseParseCommand(["report.pdf", "--images", "images"]),
    ).toThrow("--images requires --out");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--format",
        "text",
        "--out",
        "report.txt",
        "--images",
        "images",
      ]),
    ).toThrow("requires markdown or json");
    expect(() =>
      parseParseCommand([
        "report.pdf",
        "--provider",
        "llamaparse",
        "--tier",
        "fast",
      ]),
    ).toThrow("requires text or json");
  });

  test("formats markdown, text, and normalized JSON", () => {
    const result: ParsedDocument = {
      provider: "llamaparse",
      inputPath: "/tmp/report.pdf",
      jobId: "job",
      tier: "fast",
      version: "latest",
      pages: [{ pageNumber: 1, markdown: "# Report", text: "Report" }],
      markdown: "# Report",
      text: "Report",
      durationMs: 10,
    };

    expect(formatParseResult(result, "markdown")).toBe("# Report\n");
    expect(formatParseResult(result, "text")).toBe("Report\n");
    expect(JSON.parse(formatParseResult(result, "json"))).toMatchObject({
      provider: "llamaparse",
      pages: [{ pageNumber: 1 }],
    });
  });

  test("rewrites extracted image references and omits image bytes from JSON", () => {
    const result: ParsedDocument = {
      provider: "llamaparse",
      inputPath: "/tmp/report.pdf",
      jobId: "job",
      tier: "cost_effective",
      version: "latest",
      pages: [{ pageNumber: 1 }],
      markdown:
        "![embedded](original/chart.png)\n![external](https://example.com/other.png)",
      text: "",
      images: [
        {
          index: 0,
          filename: "chart.png",
          contentType: "image/png",
          sizeBytes: 8,
          image: new Blob([new Uint8Array(8)], { type: "image/png" }),
        },
      ],
      durationMs: 10,
    };

    expect(
      formatParseResult(result, "markdown", {
        outputPath: "/tmp/output/report.md",
        imageOutputDir: "/tmp/output/assets",
      }),
    ).toBe(
      "![embedded](assets/chart.png)\n![external](https://example.com/other.png)\n",
    );

    const htmlResult: ParsedDocument = {
      provider: "paddleocr",
      inputPath: "/tmp/scan.pdf",
      jobId: "job",
      model: "PaddleOCR-VL-1.6",
      pages: [{ pageNumber: 1 }],
      markdown: [
        '<img src="chart.png" width="46%" />',
        '<IMG SRC="imgs/chart.png?v=1#top" width="50%">',
        "<img alt='diagram' src='./chart.png'>",
        '<img src=chart.png data-src="chart.png">',
        "<img src=chart.png/>",
        '<img src="https://example.com/other.png">',
      ].join("\n"),
      text: "",
      images: result.images,
      durationMs: 10,
    };

    expect(
      formatParseResult(htmlResult, "markdown", {
        outputPath: "/tmp/output/scan.md",
        imageOutputDir: "/tmp/output/assets",
      }),
    ).toBe(
      [
        '<img src="assets/chart.png" width="46%" />',
        '<IMG SRC="assets/chart.png" width="50%">',
        "<img alt='diagram' src='assets/chart.png'>",
        '<img src=assets/chart.png data-src="chart.png">',
        "<img src=assets/chart.png/>",
        '<img src="https://example.com/other.png">',
        "",
      ].join("\n"),
    );

    expect(
      formatParseResult(
        {
          ...htmlResult,
          markdown:
            '![md](chart.png)\n<img src=chart.png>\n<IMG SRC="chart.png?v=2#center">',
        },
        "markdown",
        {
          outputPath: "/tmp/output/scan.md",
          imageOutputDir: "/tmp/output/my dir",
        },
      ),
    ).toBe(
      [
        "![md](<my dir/chart.png>)",
        '<img src="my dir/chart.png">',
        '<IMG SRC="my dir/chart.png">',
        "",
      ].join("\n"),
    );

    const json = JSON.parse(
      formatParseResult(result, "json", {
        imageOutputDir: "/tmp/output/assets",
      }),
    );
    expect(json.images).toEqual([
      {
        index: 0,
        filename: "chart.png",
        contentType: "image/png",
        sizeBytes: 8,
        outputPath: "/tmp/output/assets/chart.png",
      },
    ]);
  });
});

test("rejects conflicting parse destinations before calling a provider", async () => {
  for (const path of ["report.md", "report.md/images"]) {
    await expect(
      runParse(["input.pdf", "--out", "report.md", "--images", path]),
    ).rejects.toThrow("--images cannot be the output file");
  }
});

test("rolls back images if committing the document fails, including with --force", async () => {
  const dir = await mkdtemp(join(tmpdir(), "blip-parse-"));
  const images = join(dir, "images");
  const path = join(images, "one.png");
  const output = join(dir, "report.md");
  const assets = [
    {
      index: 1,
      filename: "one.png",
      contentType: "image/png",
      sizeBytes: 3,
      image: new Blob(["new"]),
    },
  ];
  try {
    await writeFile(output, "original");
    await expect(
      writeParseOutput(output, "doc", images, assets, false),
    ).rejects.toThrow("already exists");
    expect(await readdir(dir)).toEqual(["report.md"]);
    expect(await readFile(output, "utf8")).toBe("original");
    await mkdir(images);
    await writeFile(path, "previous");
    await writeFile(join(images, "unrelated"), "keep");
    await mkdir(join(dir, "blocked.md"));
    await expect(
      writeParseOutput(join(dir, "blocked.md"), "doc", images, assets, true),
    ).rejects.toThrow("directory");
    expect(await readFile(path, "utf8")).toBe("previous");
    await writeParseOutput(output, "doc", images, assets, true);
    expect(await readFile(path, "utf8")).toBe("new");
    expect(await readFile(output, "utf8")).toBe("doc");
    expect((await readdir(images)).sort()).toEqual(["one.png", "unrelated"]);
    expect((await readdir(dir)).sort()).toEqual([
      "blocked.md",
      "images",
      "report.md",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
