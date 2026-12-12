import { argumentAfter, lastArgument } from "../process-arguments.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { PdfcpuProvider } from "@src/services/document-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("PdfcpuProvider", () => {
  test("merges PDFs with config disabled and offline", async () => {
    const directory = await createTempDirectory();
    const first = await writePdf(directory, "a.pdf");
    const second = await writePdf(directory, "b.pdf");
    let capturedArgs: readonly string[] = [];
    const provider = createProvider(async (command, args) => {
      capturedArgs = args;
      await Bun.write(
        argumentAfter(args, "merge"),
        "%PDF-1.7\nmerged\n%%EOF\n",
      );
      return processResult(command, args);
    });

    const result = await provider.merge({
      inputPaths: [first, second],
      outputPath: join(directory, "merged.pdf"),
    });

    expect(result.outputPath).toBe(join(directory, "merged.pdf"));
    expect(capturedArgs.slice(0, 5)).toEqual([
      "--conf",
      "disable",
      "--offline",
      "--quiet",
      "merge",
    ]);
    expect(capturedArgs).toContain(first);
    expect(capturedArgs).toContain(second);
  });

  test("inspects normalized PDF metadata", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const provider = createProvider(async (command, args) =>
      processResult(command, args, {
        stdout: JSON.stringify({
          infos: [
            {
              version: "1.7",
              pageCount: 3,
              pageSizes: [{ width: 612, height: 792 }],
              title: "Report",
              author: "Example",
              producer: "pdfcpu",
              encrypted: false,
              linearized: true,
              bookmarks: true,
              form: false,
              signatures: false,
              keywords: ["finance", "internal"],
              properties: { dept: "ops" },
            },
          ],
        }),
      }),
    );

    const result = await provider.inspect({ inputPath: input });

    expect(result).toMatchObject({
      provider: "pdfcpu",
      inputPath: input,
      version: "1.7",
      pageCount: 3,
      pageSizes: [{ width: 612, height: 792 }],
      title: "Report",
      author: "Example",
      encrypted: false,
      linearized: true,
      bookmarks: true,
      keywords: ["finance", "internal"],
      properties: { dept: "ops" },
    });
  });

  test("validates PDFs in explicit strict or relaxed mode", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: string[][] = [];
    const provider = createProvider(async (command, args) => {
      calls.push([...args]);
      return processResult(command, args);
    });

    const strict = await provider.validate({
      inputPath: input,
      mode: "strict",
    });
    const relaxed = await provider.validate({ inputPath: input });

    expect(strict).toMatchObject({ mode: "strict", valid: true });
    expect(relaxed).toMatchObject({ mode: "relaxed", valid: true });
    expect(calls[0]).toEqual(
      expect.arrayContaining(["validate", "--mode", "strict", input]),
    );
    expect(calls[1]).toEqual(
      expect.arrayContaining(["validate", "--mode", "relaxed", input]),
    );
  });

  test("sets and removes metadata through temporary PDF copies", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: string[][] = [];
    const provider = createProvider(async (command, args) => {
      if (args.includes("info")) {
        return processResult(command, args, { stdout: infoJson(["old"]) });
      }
      calls.push([...args]);
      return processResult(command, args);
    });

    const setResult = await provider.setMetadata({
      inputPath: input,
      title: "Quarterly report",
      keywords: ["finance", "Internal", "finance"],
      properties: { dept: "ops" },
    });
    const removeResult = await provider.removeMetadata({
      inputPath: input,
      author: true,
      keywords: true,
      properties: ["dept"],
    });

    expect(setResult.outputPath).toBe(join(directory, "report-metadata.pdf"));
    expect(removeResult.outputPath).toBe(
      join(directory, "report-metadata-removed.pdf"),
    );
    expect(calls[0]).toEqual(
      expect.arrayContaining([
        "properties",
        "add",
        "Title = Quarterly report",
        "dept = ops",
      ]),
    );
    expect(calls[1]).toEqual(expect.arrayContaining(["keywords", "remove"]));
    expect(calls[2]).toEqual(
      expect.arrayContaining(["keywords", "add", "finance", "Internal"]),
    );
    expect(calls[3]).toEqual(
      expect.arrayContaining(["properties", "remove", "Author"]),
    );
    expect(calls[4]).toEqual(
      expect.arrayContaining(["properties", "remove", "dept"]),
    );
    expect(calls[5]).toEqual(expect.arrayContaining(["keywords", "remove"]));
  });

  test("discards staged property edits when inspection returns invalid keywords", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const original = await Bun.file(input).text();
    const calls: string[][] = [];
    const provider = createProvider(async (command, args) => {
      calls.push([...args]);
      if (args.includes("info")) {
        return processResult(command, args, { stdout: infoJson([" "]) });
      }
      await Bun.write(argumentAfter(args, "add"), "%PDF-1.7\nedited\n%%EOF\n");
      return processResult(command, args);
    });

    await expect(
      provider.setMetadata({
        inputPath: input,
        replace: true,
        title: "Edited",
        keywords: ["new"],
      }),
    ).rejects.toThrow("pdfcpu info returned invalid keywords");

    const flags = ["--conf", "disable", "--offline"];
    expect(calls).toEqual([
      [
        ...flags,
        "--quiet",
        "properties",
        "add",
        expect.any(String),
        "Title = Edited",
      ],
      [...flags, "info", "--json", input],
    ]);
    expect(await Bun.file(input).text()).toBe(original);
    expect(await readdir(directory)).toEqual(["report.pdf"]);
  });

  test("skips keyword removal when the PDF has no keywords", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: string[][] = [];
    const provider = createProvider(async (command, args) => {
      if (args.includes("info")) {
        return processResult(command, args, { stdout: infoJson([]) });
      }
      calls.push([...args]);
      return processResult(command, args);
    });

    await provider.setMetadata({ inputPath: input, keywords: ["finance"] });

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual(
      expect.arrayContaining(["keywords", "add", "finance"]),
    );
  });

  test("extracts, removes, and reorders selected pages", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: string[][] = [];
    const provider = createProvider(async (command, args) => {
      calls.push([...args]);
      await Bun.write(lastArgument(args), "%PDF-1.7\nchanged\n%%EOF\n");
      return processResult(command, args);
    });

    const extracted = await provider.extract({
      inputPath: input,
      pages: "1-3,7",
    });
    const removed = await provider.remove({ inputPath: input, pages: "2,5" });
    const reordered = await provider.reorder({
      inputPath: input,
      pages: "3,1,2",
    });

    expect(extracted.outputPath).toBe(join(directory, "report-extracted.pdf"));
    expect(removed.outputPath).toBe(join(directory, "report-removed.pdf"));
    expect(reordered.outputPath).toBe(join(directory, "report-reordered.pdf"));
    expect(calls[0]).toContain("trim");
    expect(calls[0]).toContain("1-3,7");
    expect(calls[1]).toEqual(
      expect.arrayContaining(["pages", "remove", "--pages", "2,5"]),
    );
    expect(calls[2]).toEqual(
      expect.arrayContaining(["collect", "--pages", "3,1,2"]),
    );
  });

  test("creates PDFs from explicit images and naturally sorted directories", async () => {
    const directory = await createTempDirectory();
    const pages = join(directory, "pages");
    await mkdir(pages, { recursive: true });
    const cover = await writeImage(directory, "cover.jpg");
    await writeImage(pages, "10.png");
    await writeImage(pages, "2.jpg");
    await writeImage(pages, "1.webp");
    await Bun.write(join(pages, "notes.txt"), "ignored");
    let capturedArgs: readonly string[] = [];
    const provider = createProvider(async (command, args) => {
      capturedArgs = args;
      await Bun.write(
        argumentAfter(args, "import"),
        "%PDF-1.7\ncreated\n%%EOF\n",
      );
      return processResult(command, args);
    });

    const result = await provider.create({
      inputPaths: [cover, pages],
      outputPath: join(directory, "book.pdf"),
    });

    expect(result.inputPaths).toEqual([
      cover,
      join(pages, "1.webp"),
      join(pages, "2.jpg"),
      join(pages, "10.png"),
    ]);
    expect(capturedArgs.slice(-4)).toEqual(result.inputPaths);
    expect(result.outputPath).toBe(join(directory, "book.pdf"));
  });

  test("splits into a new directory and rotates selected pages", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: readonly string[][] = [];
    const mutableCalls = calls as string[][];
    const provider = createProvider(async (command, args) => {
      mutableCalls.push([...args]);

      if (args.includes("split")) {
        const outputDir = argumentAfter(args, "split", 2);
        await Bun.write(
          join(outputDir, "report_1-2.pdf"),
          "%PDF-1.7\none\n%%EOF\n",
        );
        await Bun.write(
          join(outputDir, "report_3-4.pdf"),
          "%PDF-1.7\ntwo\n%%EOF\n",
        );
      } else {
        const outputPath = lastArgument(args);
        await Bun.write(outputPath, "%PDF-1.7\nrotated\n%%EOF\n");
      }

      return processResult(command, args);
    });

    const split = await provider.split({ inputPath: input, span: 2 });
    const rotated = await provider.rotate({
      inputPath: input,
      degrees: 90,
      pages: "odd",
    });

    expect(split.outputDir).toBe(join(directory, "report-split"));
    expect(split.outputPaths).toEqual([
      join(directory, "report-split", "report_1-2.pdf"),
      join(directory, "report-split", "report_3-4.pdf"),
    ]);
    expect(rotated.outputPath).toBe(join(directory, "report-rotated.pdf"));
    expect(mutableCalls[1]).toContain("--pages");
    expect(mutableCalls[1]).toContain("odd");
  });

  test("rejects invalid structural requests before process execution", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    let calls = 0;
    const provider = createProvider(async (command, args) => {
      calls += 1;
      return processResult(command, args);
    });

    await expect(
      provider.merge({
        inputPaths: [input],
        outputPath: join(directory, "out.pdf"),
      }),
    ).rejects.toThrow("at least two");
    const second = await writePdf(directory, "second.pdf");
    await expect(
      provider.merge({
        inputPaths: [input, second],
        outputPath: input,
        overwrite: true,
      }),
    ).rejects.toThrow("must differ from every input file");
    await expect(provider.split({ inputPath: input, span: 0 })).rejects.toThrow(
      "positive integer",
    );
    await expect(
      provider.rotate({ inputPath: input, degrees: 45 }),
    ).rejects.toThrow("multiple of 90");
    await expect(
      provider.extract({ inputPath: input, pages: "   " }),
    ).rejects.toThrow("page selection must not be empty");
    await expect(provider.setMetadata({ inputPath: input })).rejects.toThrow(
      "requires at least one metadata value",
    );
    await expect(provider.removeMetadata({ inputPath: input })).rejects.toThrow(
      "requires at least one metadata field",
    );
    const emptyDirectory = join(directory, "empty");
    await mkdir(emptyDirectory);
    await expect(
      provider.create({
        inputPaths: [emptyDirectory],
        outputPath: join(directory, "created.pdf"),
      }),
    ).rejects.toThrow("contains no supported images");
    expect(calls).toBe(0);
  });
});

function createProvider(
  runner: (command: string, args: readonly string[]) => Promise<ProcessResult>,
): PdfcpuProvider {
  return new PdfcpuProvider(
    { binary: "custom-pdfcpu", timeoutMs: 1234 },
    { which: () => "/bin/custom-pdfcpu", runProcess: runner },
  );
}

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-pdfcpu-test-"));
  directories.push(directory);
  return directory;
}

async function writePdf(directory: string, name: string): Promise<string> {
  const path = join(directory, name);
  await Bun.write(path, "%PDF-1.7\nsource\n%%EOF\n");
  return path;
}

async function writeImage(directory: string, name: string): Promise<string> {
  const path = join(directory, name);
  await Bun.write(path, "image");
  return path;
}

function infoJson(keywords: string[]): string {
  return JSON.stringify({
    infos: [
      {
        version: "1.7",
        pageCount: 1,
        pageSizes: [{ width: 612, height: 792 }],
        encrypted: false,
        linearized: false,
        bookmarks: false,
        form: false,
        signatures: false,
        keywords,
        properties: {},
      },
    ],
  });
}

function processResult(
  command: string,
  args: readonly string[],
  override: Partial<ProcessResult> = {},
): ProcessResult {
  return {
    command,
    args,
    exitCode: 0,
    stdout: "",
    stderr: "",
    durationMs: 1,
    timedOut: false,
    ...override,
  };
}
