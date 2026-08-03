import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, test } from "bun:test";

import {
  defaultYtDlpConfig,
  YtDlpNotFoundError,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  );
});

describe("YtDlpProvider", () => {
  test("reports a missing binary without spawning a process", async () => {
    let spawned = false;
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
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

  test("throws a specific error when download cannot find yt-dlp", async () => {
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => null,
    });

    await expect(
      provider.download({ url: "https://www.youtube.com/watch?v=video" }),
    ).rejects.toBeInstanceOf(YtDlpNotFoundError);
  });

  test("builds the yt-dlp command and returns final output paths", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "blip-yt-dlp-"));
    temporaryDirectories.push(outputDir);
    const outputPath = join(resolve(outputDir), "video.webm");

    let invocation:
      | { command: string; args: readonly string[]; timeoutMs?: number }
      | undefined;

    const provider = new YtDlpProvider(
      {
        ...defaultYtDlpConfig,
        downloadDir: outputDir,
        timeoutMs: 1234,
      },
      {
        which: () => "/usr/bin/yt-dlp",
        runProcess: async (command, args, options) => {
          invocation = { command, args, timeoutMs: options?.timeoutMs };
          return successfulResult(`${outputPath}\n`);
        },
      },
    );

    const result = await provider.download({
      url: "https://www.youtube.com/watch?v=video",
      outputTemplate: "%(title)s.%(ext)s",
    });

    expect(invocation).toEqual({
      command: "/usr/bin/yt-dlp",
      args: [
        "--ignore-config",
        "--no-playlist",
        "--no-js-runtimes",
        "--js-runtimes",
        "bun",
        "--paths",
        resolve(outputDir),
        "--print",
        "after_move:filepath",
        "--no-simulate",
        "--output",
        "%(title)s.%(ext)s",
        "https://www.youtube.com/watch?v=video",
      ],
      timeoutMs: 1234,
    });
    expect(result.outputPaths).toEqual([outputPath]);
  });

  test("rejects output templates containing paths", async () => {
    let spawned = false;
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => "/usr/bin/yt-dlp",
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    await expect(
      provider.download({
        url: "https://www.youtube.com/watch?v=video",
        outputTemplate: "../%(title)s.%(ext)s",
      }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(spawned).toBe(false);
  });
});

function successfulResult(stdout = "yt-dlp output\n"): ProcessResult {
  return {
    command: "/usr/bin/yt-dlp",
    args: [],
    exitCode: 0,
    stdout,
    stderr: "",
    durationMs: 10,
    timedOut: false,
  };
}
