import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { GhostscriptProvider } from "@src/services/document-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("GhostscriptProvider", () => {
  test("compresses with Blip-owned downsampling settings", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "scan.pdf");
    await Bun.write(inputPath, `%PDF-1.7\n${"x".repeat(200)}\n%%EOF\n`);
    let capturedArgs: readonly string[] = [];
    const provider = new GhostscriptProvider(
      { binary: "custom-gs", timeoutMs: 1234 },
      {
        which: () => "/bin/custom-gs",
        async runProcess(command, args) {
          expect(command).toBe("/bin/custom-gs");
          capturedArgs = args;
          const outputArg = args.find((arg) => arg.startsWith("-sOutputFile="));
          expect(outputArg).toBeDefined();
          await Bun.write(
            outputArg!.slice("-sOutputFile=".length),
            "%PDF-1.7\n%%EOF\n",
          );
          return processResult(command, args);
        },
      },
    );

    const result = await provider.compress({ inputPath, level: "strong" });

    expect(result.provider).toBe("ghostscript");
    expect(result.level).toBe("strong");
    expect(result.outputPath).toBe(join(directory, "scan-compressed.pdf"));
    expect(await Bun.file(result.outputPath).text()).toStartWith("%PDF-");
    expect(capturedArgs).toContain("-dColorImageResolution=96");
    expect(capturedArgs).toContain("-dGrayImageResolution=96");
    expect(capturedArgs).toContain("-dMonoImageResolution=200");
    expect(capturedArgs.some((arg) => arg.includes("PDFSETTINGS"))).toBe(false);
  });

  test("renders selected pages to validated PNG files", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nsource\n%%EOF\n");
    let capturedArgs: readonly string[] = [];
    const provider = new GhostscriptProvider(
      { binary: "custom-gs", timeoutMs: 1234 },
      {
        which: () => "/bin/custom-gs",
        async runProcess(command, args) {
          capturedArgs = args;
          const outputArg = args.find((arg) => arg.startsWith("-sOutputFile="));
          expect(outputArg).toBeDefined();
          const outputTemplate = outputArg!.slice("-sOutputFile=".length);
          const outputPath = outputTemplate.replace("%03d", "001");
          await Bun.write(
            outputPath,
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]),
          );
          return processResult(command, args);
        },
      },
    );

    const result = await provider.render({
      inputPath,
      pages: "1,3",
      dpi: 200,
    });

    expect(result.outputDir).toBe(join(directory, "report-rendered"));
    expect(result.outputPaths).toEqual([
      join(directory, "report-rendered", "page-001.png"),
    ]);
    expect(result.format).toBe("png");
    expect(result.dpi).toBe(200);
    expect(capturedArgs).toContain("-sDEVICE=png16m");
    expect(capturedArgs).toContain("-r200");
    expect(capturedArgs).toContain("-sPageList=1,3");
  });

  test("validates JPEG-only render quality before spawning", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nsource\n%%EOF\n");
    let calls = 0;
    const provider = new GhostscriptProvider(
      {},
      {
        which: () => "/bin/gs",
        async runProcess(command, args) {
          calls += 1;
          return processResult(command, args);
        },
      },
    );

    await expect(
      provider.render({ inputPath, format: "png", quality: 90 }),
    ).rejects.toThrow("supported only for JPEG");
    expect(calls).toBe(0);
  });

  test("requires replace when an explicit output is the input file", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "source.pdf");
    await Bun.write(inputPath, "%PDF-1.7\nsource\n%%EOF\n");
    let calls = 0;
    const provider = new GhostscriptProvider(
      {},
      {
        which: () => "/bin/gs",
        async runProcess(command, args) {
          calls += 1;
          return processResult(command, args);
        },
      },
    );

    await expect(
      provider.compress({
        inputPath,
        outputPath: inputPath,
        overwrite: true,
      }),
    ).rejects.toThrow("use replace");
    expect(calls).toBe(0);
  });

  test("does not commit output when compression grows the file", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "small.pdf");
    await Bun.write(inputPath, "%PDF-1.7\n%%EOF\n");
    const provider = new GhostscriptProvider(
      {},
      {
        which: () => "/bin/gs",
        async runProcess(command, args) {
          const outputArg = args.find((arg) =>
            arg.startsWith("-sOutputFile="),
          )!;
          await Bun.write(
            outputArg.slice("-sOutputFile=".length),
            `%PDF-1.7\n${"x".repeat(100)}\n%%EOF\n`,
          );
          return processResult(command, args);
        },
      },
    );

    await expect(provider.compress({ inputPath })).rejects.toThrow(
      "did not produce a smaller file",
    );
    expect(
      await Bun.file(join(directory, "small-compressed.pdf")).exists(),
    ).toBe(false);
  });
});

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-ghostscript-test-"));
  directories.push(directory);
  return directory;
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
