import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, test } from "bun:test";

import {
  defaultYtDlpConfig,
  YtDlpNotFoundError,
  YtDlpProcessError,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const temporaryDirectories: string[] = [];
const pathPrefix = "__BLIP_PATH__";
const metadataPrefix = "__BLIP_METADATA__";

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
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

  test("builds the download command without forcing a JS runtime", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-");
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
          return successfulResult(`${pathPrefix}${outputPath}\n`);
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
        "--format-sort",
        "res:1080",
        "--paths",
        resolve(outputDir),
        "--output",
        "%(title)s.%(ext)s",
        "--print",
        "after_move:__BLIP_PATH__%(filepath)s",
        "--no-simulate",
        "--",
        "https://www.youtube.com/watch?v=video",
      ],
      timeoutMs: 1234,
    });
    expect(invocation?.args).not.toContain("--js-runtimes");
    expect(result.outputPaths).toEqual([outputPath]);
  });

  test("downloads with an info JSON and selected metadata", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-meta-");
    const outputPath = join(resolve(outputDir), "video.webm");
    let args: readonly string[] = [];
    const provider = createProvider(
      outputDir,
      async (_command, invocationArgs) => {
        args = invocationArgs;
        return successfulResult(
          `${metadataPrefix}${JSON.stringify({ id: "video", title: "Title", uploader: "Person" })}\n` +
            `${pathPrefix}${outputPath}\n`,
        );
      },
    );

    const result = await provider.download({
      url: "https://www.youtube.com/watch?v=video",
      writeMetadata: true,
      metadataFields: ["title"],
    });

    expect(args).toContain("--write-info-json");
    expect(args).toContain("video:__BLIP_METADATA__%()j");
    expect(result.metadata).toEqual({ title: "Title" });
    expect(result.metadataFileWritten).toBe(true);
  });

  test("rejects playlist metadata even when a download path was reported", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-");
    const provider = createProvider(outputDir, async () =>
      successfulResult(
        [
          pathPrefix + join(outputDir, "video.mp4"),
          metadataPrefix + JSON.stringify({ _type: "playlist" }),
        ].join("\r\n"),
      ),
    );

    await expect(
      provider.download({
        url: "https://example.com/video",
        writeMetadata: true,
      }),
    ).rejects.toThrow("yt-dlp returned unsupported metadata JSON");
  });

  test("extracts metadata and tolerates missing fields", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-info-");
    let args: readonly string[] = [];
    const provider = createProvider(
      outputDir,
      async (_command, invocationArgs) => {
        args = invocationArgs;
        return successfulResult(
          JSON.stringify({ id: "video", title: "Title" }),
        );
      },
    );

    const result = await provider.getMetadata({
      url: "https://www.youtube.com/watch?v=video",
    });

    expect(args.slice(-2)).toEqual([
      "--",
      "https://www.youtube.com/watch?v=video",
    ]);
    expect(result.metadata).toEqual({ id: "video", title: "Title" });
  });

  test("writes selected metadata JSON when an output directory is provided", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-save-");
    const provider = createProvider(outputDir, async () =>
      successfulResult(
        JSON.stringify({ id: "video", title: "Title", uploader: "Person" }),
      ),
    );

    const result = await provider.getMetadata({
      url: "https://www.youtube.com/watch?v=video",
      outputDir,
      metadataFields: ["title"],
    });

    const outputPath = join(resolve(outputDir), "video.json");
    expect(result.outputPath).toBe(outputPath);
    expect(JSON.parse(await readFile(outputPath, "utf8"))).toEqual({
      title: "Title",
    });
  });

  test("preserves existing metadata files", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-save-");
    const path = join(outputDir, "video.json");
    await Bun.write(path, "original");
    const provider = createProvider(outputDir, async () =>
      successfulResult(JSON.stringify({ id: "video" })),
    );

    await expect(
      provider.getMetadata({
        url: "https://www.youtube.com/watch?v=video",
        outputDir,
      }),
    ).rejects.toMatchObject({ code: "EEXIST" });
    expect(await Bun.file(path).text()).toBe("original");
  });

  test("retrieves bounded comments and filters selected fields", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-comments-");
    let args: readonly string[] = [];
    const provider = createProvider(
      outputDir,
      async (_command, invocationArgs) => {
        args = invocationArgs;
        return successfulResult(
          JSON.stringify({
            title: "Title",
            comments: [
              { id: "1", text: "one", author: "a" },
              { id: "2", text: "two", author: "b" },
            ],
          }),
        );
      },
    );

    const result = await provider.getMetadata({
      url: "https://www.youtube.com/watch?v=video",
      metadataFields: ["title"],
      includeComments: true,
      commentLimit: 1,
    });

    expect(args).toContain("--write-comments");
    expect(args).toContain("youtube:max_comments=1");
    expect(result.metadata).toEqual({
      title: "Title",
      comments: [{ id: "1", text: "one", author: "a" }],
    });
  });

  test("passes an existing cookies file", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-auth-");
    const cookiesFile = join(outputDir, "session.txt");
    let args: readonly string[] = [];
    const provider = new YtDlpProvider(
      { ...defaultYtDlpConfig, downloadDir: outputDir, cookiesFile },
      {
        which: () => "/usr/bin/yt-dlp",
        fileExists: async (path) => path === resolve(cookiesFile),
        runProcess: async (_command, invocationArgs) => {
          args = invocationArgs;
          return successfulResult(JSON.stringify({ id: "video" }));
        },
      },
    );

    await provider.getMetadata({
      url: "https://www.youtube.com/watch?v=video",
    });

    expect(args).toContain("--cookies");
    expect(args).toContain(resolve(cookiesFile));
  });

  test("rejects a missing cookies file without exposing its path", async () => {
    const outputDir = await createTemporaryDirectory(
      "blip-yt-dlp-missing-auth-",
    );
    const cookiesFile = join(outputDir, "session.txt");
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => "/usr/bin/yt-dlp",
      fileExists: async () => false,
    });

    try {
      await provider.getMetadata({
        url: "https://www.youtube.com/watch?v=video",
        cookiesFile,
      });
      throw new Error("expected getMetadata to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(YtDlpProcessError);
      expect((error as Error).message).not.toContain(cookiesFile);
    }
  });

  test("redacts a cookies path from process errors", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-redact-");
    const cookiesFile = join(outputDir, "session.txt");
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => "/usr/bin/yt-dlp",
      fileExists: async () => true,
      runProcess: async () => ({
        ...successfulResult(),
        exitCode: 1,
        stderr: `failed to load ${resolve(cookiesFile)}`,
      }),
    });

    try {
      await provider.getMetadata({
        url: "https://www.youtube.com/watch?v=video",
        cookiesFile,
      });
      throw new Error("expected getMetadata to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(YtDlpProcessError);
      const processError = error as YtDlpProcessError;
      expect(processError.stderr).toContain("<cookies-file>");
      expect(processError.stderr).not.toContain(resolve(cookiesFile));
    }
  });

  test("rejects malformed metadata JSON without echoing it", async () => {
    const outputDir = await createTemporaryDirectory("blip-yt-dlp-invalid-");
    const malformed = "{invalid-json";
    const provider = createProvider(outputDir, async () =>
      successfulResult(malformed),
    );

    try {
      await provider.getMetadata({
        url: "https://www.youtube.com/watch?v=video",
      });
      throw new Error("expected getMetadata to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(YtDlpProcessError);
      expect((error as Error).message).not.toContain(malformed);
    }
  });

  test("rejects known YouTube collection URLs before spawning", async () => {
    let spawned = false;
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => "/usr/bin/yt-dlp",
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    await expect(
      provider.getMetadata({
        url: "https://www.youtube.com/@example/videos",
      }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(spawned).toBe(false);
  });

  test("rejects option-shaped URLs before spawning", async () => {
    let spawned = false;
    const provider = new YtDlpProvider(defaultYtDlpConfig, {
      which: () => "/usr/bin/yt-dlp",
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    await expect(
      provider.download({ url: "--version" }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      provider.getMetadata({ url: "--version" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(spawned).toBe(false);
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

async function createTemporaryDirectory(prefix: string): Promise<string> {
  const outputDir = await mkdtemp(join(tmpdir(), prefix));
  temporaryDirectories.push(outputDir);
  return outputDir;
}

function createProvider(
  outputDir: string,
  processRunner: (
    command: string,
    args: readonly string[],
  ) => Promise<ProcessResult>,
): YtDlpProvider {
  return new YtDlpProvider(
    { ...defaultYtDlpConfig, downloadDir: outputDir },
    {
      which: () => "/usr/bin/yt-dlp",
      runProcess: processRunner,
    },
  );
}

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
