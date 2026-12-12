import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, test } from "bun:test";

import {
  Aria2cNotFoundError,
  Aria2cProvider,
  defaultAria2cConfig,
} from "@src/services/media-downloader/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("Aria2cProvider", () => {
  test("reports a missing binary without spawning a process", async () => {
    let spawned = false;
    const provider = new Aria2cProvider(defaultAria2cConfig, {
      which: () => null,
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    const diagnostic = await provider.diagnose();

    expect(diagnostic.ok).toBe(false);
    expect(diagnostic.error).toContain("executable not found");
    expect(spawned).toBe(false);
  });

  test("throws a specific error when download cannot find aria2c", async () => {
    const provider = new Aria2cProvider(defaultAria2cConfig, {
      which: () => null,
    });

    await expect(
      provider.download({ url: "https://example.com/file.zip" }),
    ).rejects.toBeInstanceOf(Aria2cNotFoundError);
  });

  test("builds the aria2c command with a safe output file", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "blip-aria2c-"));
    temporaryDirectories.push(outputDir);

    let invocation:
      | { command: string; args: readonly string[]; timeoutMs?: number }
      | undefined;

    const provider = new Aria2cProvider(
      {
        ...defaultAria2cConfig,
        downloadDir: outputDir,
        timeoutMs: 1234,
      },
      {
        which: () => "/usr/bin/aria2c",
        runProcess: async (command, args, options) => {
          invocation = { command, args, timeoutMs: options?.timeoutMs };
          const dir = args[0]?.slice("--dir=".length);
          if (!dir) throw new Error("missing aria2c download directory");
          await Bun.write(join(dir, "archive.zip"), "download");
          return successfulResult();
        },
      },
    );

    const result = await provider.download({
      url: "https://example.com/file.zip",
      fileName: "archive.zip",
    });

    expect(invocation).toEqual({
      command: "/usr/bin/aria2c",
      args: [
        expect.stringContaining(`--dir=${resolve(outputDir)}/.blip-aria2c-`),
        "--summary-interval=0",
        "--console-log-level=notice",
        "--out=archive.zip",
        "--",
        "https://example.com/file.zip",
      ],
      timeoutMs: 1234,
    });
    expect(result.outputPath).toBe(join(resolve(outputDir), "archive.zip"));
    expect(await Bun.file(join(outputDir, "archive.zip")).text()).toBe(
      "download",
    );
    expect(await readdir(outputDir)).toEqual(["archive.zip"]);
  });

  test("preserves a named output even if it appears during a download", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "blip-aria2c-"));
    temporaryDirectories.push(outputDir);
    const outputPath = join(outputDir, "archive.zip");
    let downloads = 0;
    const provider = new Aria2cProvider(defaultAria2cConfig, {
      which: () => "/usr/bin/aria2c",
      runProcess: async (_, args) => {
        downloads++;
        const dir = args[0]?.slice("--dir=".length);
        if (!dir) throw new Error("missing aria2c download directory");
        await Bun.write(join(dir, "archive.zip"), "download");
        await Bun.write(outputPath, "original");
        return successfulResult();
      },
    });
    const request = {
      url: "https://example.com/file.zip",
      outputDir,
      fileName: "archive.zip",
    };
    await expect(provider.download(request)).rejects.toThrow("already exists");
    await expect(provider.download(request)).rejects.toThrow("already exists");
    expect(downloads).toBe(1);
    expect(await Bun.file(outputPath).text()).toBe("original");
    expect(await readdir(outputDir)).toEqual(["archive.zip"]);
  });

  test("rejects option-shaped URLs before spawning", async () => {
    let spawned = false;
    const provider = new Aria2cProvider(defaultAria2cConfig, {
      which: () => "/usr/bin/aria2c",
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    await expect(
      provider.download({ url: "--version" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(spawned).toBe(false);
  });
});

function successfulResult(): ProcessResult {
  return {
    command: "/usr/bin/aria2c",
    args: [],
    exitCode: 0,
    stdout: "aria2 version 1.37.0\n",
    stderr: "",
    durationMs: 10,
    timedOut: false,
  };
}
