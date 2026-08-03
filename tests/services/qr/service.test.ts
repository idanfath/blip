import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { QrService } from "@src/services/qr/index.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  );
});

describe("QrService", () => {
  test("renders a QR code with the installed encoder", async () => {
    const result = await new QrService().generate({ content: "hello" });

    expect(result.output).toBe("terminal");

    if (result.output === "terminal") {
      expect(result.text.trim().length).toBeGreaterThan(0);
    }
  });

  test("renders PNG bytes with the installed encoder", async () => {
    let png: Uint8Array | undefined;
    const service = new QrService({
      ensureDirectory: async () => {},
      writeOutputFile: async (_path, contents) => {
        png = contents;
      },
    });

    await service.generate({ content: "hello", outputPath: "code.png" });

    expect(png?.slice(0, 8)).toEqual(
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    );
  });

  test("returns terminal output when no file path is provided", async () => {
    const service = new QrService({
      renderTerminal: async (content) => `qr:${content}`,
    });

    await expect(service.generate({ content: "hello" })).resolves.toEqual({
      output: "terminal",
      text: "qr:hello",
    });
  });

  test("writes PNG output and creates parent directories", async () => {
    const directory = await createTemporaryDirectory();
    const outputPath = join(directory, "nested", "code.png");
    const service = new QrService({
      renderPng: async () => new Uint8Array([1, 2, 3]),
    });

    await expect(
      service.generate({ content: "hello", outputPath }),
    ).resolves.toEqual({
      output: "file",
      outputPath: resolve(outputPath),
    });
    expect([...await readFile(outputPath)]).toEqual([1, 2, 3]);
  });

  test("refuses to overwrite an existing file unless requested", async () => {
    const directory = await createTemporaryDirectory();
    const outputPath = join(directory, "code.png");
    const service = new QrService({
      renderPng: async () => new Uint8Array([4, 5, 6]),
    });

    await service.generate({ content: "first", outputPath });
    await expect(
      service.generate({ content: "second", outputPath }),
    ).rejects.toThrow("QR output file already exists");

    await service.generate({
      content: "second",
      outputPath,
      overwrite: true,
    });
    expect([...await readFile(outputPath)]).toEqual([4, 5, 6]);
  });

  test("rejects empty content and non-PNG output", async () => {
    const service = new QrService();

    await expect(service.generate({ content: "   " })).rejects.toBeInstanceOf(
      TypeError,
    );
    await expect(
      service.generate({ content: "hello", outputPath: "code.svg" }),
    ).rejects.toBeInstanceOf(TypeError);
  });
});

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-qr-"));
  temporaryDirectories.push(directory);
  return directory;
}
