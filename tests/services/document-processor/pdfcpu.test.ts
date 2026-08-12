import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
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
      const mergeIndex = args.indexOf("merge");
      await Bun.write(args[mergeIndex + 1]!, "%PDF-1.7\nmerged\n%%EOF\n");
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

  test("splits into a new directory and rotates selected pages", async () => {
    const directory = await createTempDirectory();
    const input = await writePdf(directory, "report.pdf");
    const calls: readonly string[][] = [];
    const mutableCalls = calls as string[][];
    const provider = createProvider(async (command, args) => {
      mutableCalls.push([...args]);
      const splitIndex = args.indexOf("split");

      if (splitIndex >= 0) {
        const outputDir = args[splitIndex + 2]!;
        await Bun.write(
          join(outputDir, "report_1-2.pdf"),
          "%PDF-1.7\none\n%%EOF\n",
        );
        await Bun.write(
          join(outputDir, "report_3-4.pdf"),
          "%PDF-1.7\ntwo\n%%EOF\n",
        );
      } else {
        const outputPath = args.at(-1)!;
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

function processResult(
  command: string,
  args: readonly string[],
): ProcessResult {
  return {
    command,
    args,
    exitCode: 0,
    stdout: "",
    stderr: "",
    durationMs: 1,
    timedOut: false,
  };
}
