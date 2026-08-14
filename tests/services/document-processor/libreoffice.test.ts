import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LibreOfficeProvider } from "@src/services/document-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("LibreOfficeProvider", () => {
  test("converts through an isolated profile and commits a validated PDF", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "quarterly report.docx");
    await Bun.write(inputPath, "office fixture");
    let capturedArgs: readonly string[] = [];
    const provider = new LibreOfficeProvider(
      { binary: "custom-libreoffice", timeoutMs: 1234 },
      {
        which: () => "/bin/custom-libreoffice",
        async runProcess(command, args) {
          expect(command).toBe("/bin/custom-libreoffice");
          capturedArgs = args;
          const outputIndex = args.indexOf("--outdir");
          expect(outputIndex).toBeGreaterThan(-1);
          await Bun.write(
            join(args[outputIndex + 1]!, "quarterly report.pdf"),
            "%PDF-1.7\n%%EOF\n",
          );
          return processResult(command, args);
        },
      },
    );

    const result = await provider.convertToPdf({ inputPath });

    expect(result).toMatchObject({
      provider: "libreoffice",
      operation: "convert",
      inputPath,
      inputFormat: "docx",
      outputPath: join(directory, "quarterly report.pdf"),
      format: "pdf",
    });
    expect(await Bun.file(result.outputPath).text()).toStartWith("%PDF-");
    expect(capturedArgs).toContain("--headless");
    expect(capturedArgs).toContain("--convert-to");
    expect(capturedArgs).toContain("pdf");
    expect(
      capturedArgs.some((arg) =>
        arg.startsWith("-env:UserInstallation=file://"),
      ),
    ).toBe(true);
    expect(capturedArgs.at(-1)).toBe(inputPath);
  });

  test("rejects unsupported inputs and unsafe overwrite before spawning", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "notes.txt");
    await Bun.write(inputPath, "notes");
    let calls = 0;
    const provider = new LibreOfficeProvider(
      {},
      {
        which: () => "/bin/libreoffice",
        async runProcess(command, args) {
          calls += 1;
          return processResult(command, args);
        },
      },
    );

    await expect(provider.convertToPdf({ inputPath })).rejects.toThrow(
      "office input must use one of: docx, pptx, xlsx",
    );
    const validPath = join(directory, "report.docx");
    await Bun.write(validPath, "office fixture");
    await expect(
      provider.convertToPdf({ inputPath: validPath, overwrite: true }),
    ).rejects.toThrow("office overwrite requires an explicit output path");
    expect(calls).toBe(0);
  });

  test("reports a process timeout", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.docx");
    await Bun.write(inputPath, "office fixture");
    const provider = new LibreOfficeProvider(
      { timeoutMs: 2500 },
      {
        which: () => "/bin/libreoffice",
        async runProcess(command, args, options) {
          expect(options?.timeoutMs).toBe(2500);
          return processResult(command, args, { timedOut: true });
        },
      },
    );

    await expect(provider.convertToPdf({ inputPath })).rejects.toThrow(
      "LibreOffice conversion timed out",
    );
  });

  test("reports only the first line of a non-zero process error", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.docx");
    await Bun.write(inputPath, "office fixture");
    const provider = new LibreOfficeProvider(
      {},
      {
        which: () => "/bin/libreoffice",
        async runProcess(command, args) {
          return processResult(command, args, {
            exitCode: 7,
            stderr: "conversion failed\nsecret second line",
          });
        },
      },
    );

    const failure = await provider.convertToPdf({ inputPath }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe(
      "LibreOffice conversion failed with exit code 7: conversion failed",
    );
  });

  test("rejects missing or malformed PDFs and cleans temporary artifacts", async () => {
    for (const output of ["missing", "malformed"] as const) {
      const directory = await createTempDirectory();
      const inputPath = join(directory, `${output}.docx`);
      await Bun.write(inputPath, "office fixture");
      const provider = new LibreOfficeProvider(
        {},
        {
          which: () => "/bin/libreoffice",
          async runProcess(command, args) {
            if (output === "malformed") {
              const outputIndex = args.indexOf("--outdir");
              await Bun.write(
                join(args[outputIndex + 1]!, `${output}.pdf`),
                "not a PDF",
              );
            }
            return processResult(command, args);
          },
        },
      );

      await expect(provider.convertToPdf({ inputPath })).rejects.toThrow(
        output === "missing"
          ? "PDF processor completed without producing an output file"
          : "PDF output is not a PDF file",
      );
      expect(await readdir(directory)).toEqual([`${output}.docx`]);
    }
  });

  test("preserves an existing destination when conversion fails", async () => {
    const directory = await createTempDirectory();
    const inputPath = join(directory, "report.docx");
    const outputPath = join(directory, "report.pdf");
    const existingContent = "%PDF-1.7\nexisting\n%%EOF\n";
    await Bun.write(inputPath, "office fixture");
    await Bun.write(outputPath, existingContent);
    const provider = new LibreOfficeProvider(
      {},
      {
        which: () => "/bin/libreoffice",
        async runProcess(command, args) {
          return processResult(command, args, {
            exitCode: 1,
            stderr: "conversion failed",
          });
        },
      },
    );

    await expect(
      provider.convertToPdf({ inputPath, outputPath, overwrite: true }),
    ).rejects.toThrow("LibreOffice conversion failed with exit code 1");
    expect(await Bun.file(outputPath).text()).toBe(existingContent);
    expect((await readdir(directory)).sort()).toEqual([
      "report.docx",
      "report.pdf",
    ]);
  });

  test("diagnoses the configured LibreOffice binary", async () => {
    const provider = new LibreOfficeProvider(
      { binary: "custom-libreoffice" },
      {
        which: () => "/usr/bin/libreoffice",
        async runProcess(command, args) {
          return {
            ...processResult(command, args),
            stdout: "LibreOffice 26.2.5.2\n",
          };
        },
      },
    );

    await expect(provider.diagnose()).resolves.toEqual({
      name: "libreoffice",
      ok: true,
      configuredBinary: "custom-libreoffice",
      resolvedPath: "/usr/bin/libreoffice",
      version: "LibreOffice 26.2.5.2",
    });
  });
});

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-libreoffice-test-"));
  directories.push(directory);
  return directory;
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
