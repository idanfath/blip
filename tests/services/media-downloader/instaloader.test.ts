import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, test } from "bun:test";

import {
  defaultInstaloaderConfig,
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderProvider,
} from "@src/services/media-downloader/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

describe("InstaloaderProvider", () => {
  test("reports a missing binary without spawning a process", async () => {
    let spawned = false;
    const provider = new InstaloaderProvider(defaultInstaloaderConfig, {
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

  test("throws a specific error when download cannot find Instaloader", async () => {
    const provider = new InstaloaderProvider(defaultInstaloaderConfig, {
      which: () => null,
    });

    await expect(
      provider.download({ url: "https://www.instagram.com/p/ABC123/" }),
    ).rejects.toBeInstanceOf(InstaloaderNotFoundError);
  });

  test("downloads every media file from a single post", async () => {
    let invocation:
      | { command: string; args: readonly string[]; timeoutMs?: number }
      | undefined;
    const outputDir = resolve("storage/instagram");
    const provider = createProvider({
      listDirectory: async () => ["ABC123.jpg", "ABC123_2.mp4", "other.jpg"],
      runProcess: async (command, args, options) => {
        invocation = { command, args, timeoutMs: options?.timeoutMs };
        return successfulResult();
      },
    });

    const result = await provider.download({
      url: "https://www.instagram.com/p/ABC123/?utm_source=test",
      outputDir,
    });

    expect(invocation).toEqual({
      command: "/usr/bin/instaloader",
      args: [
        "--quiet",
        "--no-captions",
        "--no-video-thumbnails",
        "--no-profile-pic",
        "--sanitize-paths",
        "--dirname-pattern",
        outputDir,
        "--filename-pattern",
        "ABC123",
        "--no-metadata-json",
        "--",
        "-ABC123",
      ],
      timeoutMs: defaultInstaloaderConfig.timeoutMs,
    });
    expect(result.outputPaths).toEqual([
      join(outputDir, "ABC123.jpg"),
      join(outputDir, "ABC123_2.mp4"),
    ]);
  });

  test("downloads included ranges after exclusions with native slide selection", async () => {
    const outputDir = resolve("storage/instagram");
    const invocations: string[][] = [];
    const provider = createProvider({
      listDirectory: async (path) =>
        path === outputDir
          ? [
              "ABC123_1.jpg",
              "ABC123_2.jpg",
              "ABC123_3.mp4",
              "ABC123_4.jpg",
              "ABC123_10.jpg",
            ]
          : ["ABC123.json"],
      readTextFile: async () => carouselMetadataJson,
      runProcess: async (_command, args) => {
        invocations.push([...args]);
        return successfulResult();
      },
    });

    const result = await provider.download({
      url: "https://www.instagram.com/p/ABC123/",
      outputDir,
      itemSelection: [{ start: 1, end: 4 }],
      itemExclusion: [{ start: 2, end: 2 }],
    });

    expect(
      invocations
        .filter((args) => args.includes("--slide"))
        .map((args) => args[args.indexOf("--slide") + 1]),
    ).toEqual(["1", "3-4"]);
    expect(invocations[0]).toContain("--no-pictures");
    expect(result.outputPaths).toEqual([
      join(outputDir, "ABC123_1.jpg"),
      join(outputDir, "ABC123_3.mp4"),
      join(outputDir, "ABC123_4.jpg"),
    ]);
    expect(result.durationMs).toBe(30);
  });

  test("rejects media item selection beyond the carousel length", async () => {
    let invocations = 0;
    const provider = createProvider({
      listDirectory: async () => ["ABC123.json"],
      readTextFile: async () => metadataJson,
      runProcess: async () => {
        invocations += 1;
        return successfulResult();
      },
    });

    await expect(
      provider.download({
        url: "https://www.instagram.com/p/ABC123/",
        itemSelection: [{ start: 3, end: 3 }],
      }),
    ).rejects.toThrow(
      "media item selection requests item 3, but only 2 items are available",
    );
    expect(invocations).toBe(1);
  });

  test("extracts selected metadata without downloading media", async () => {
    let args: readonly string[] = [];
    let removed = false;
    const provider = createProvider({
      listDirectory: async () => ["ABC123.json"],
      readTextFile: async () => metadataJson,
      runProcess: async (_command, invocationArgs) => {
        args = invocationArgs;
        return successfulResult();
      },
      removeDirectory: async () => {
        removed = true;
      },
    });

    const result = await provider.getMetadata({
      url: "https://www.instagram.com/reel/ABC123/",
      metadataFields: [
        "shortcode",
        "caption",
        "ownerUsername",
        "mediaCount",
        "media",
      ],
    });

    expect(args).toContain("--no-pictures");
    expect(args).toContain("--no-videos");
    expect(args).toContain("--no-compress-json");
    expect(result.metadata).toEqual({
      shortcode: "ABC123",
      caption: "Hello #Bun @openai",
      ownerUsername: "person",
      mediaCount: 2,
      media: [
        {
          index: 1,
          type: "GraphImage",
          isVideo: false,
          thumbnail: "https://example.com/one.jpg",
        },
        {
          index: 2,
          type: "GraphVideo",
          isVideo: true,
          thumbnail: "https://example.com/two.jpg",
          videoUrl: "https://example.com/two.mp4",
        },
      ],
    });
    expect(removed).toBe(true);
  });

  test("cleans up temporary files when the exact post JSON is malformed", async () => {
    let removed: string | undefined;
    const provider = createProvider({
      listDirectory: async () => ["ABC123-other.json", "ABC123.json"],
      readTextFile: async (path) =>
        path === join("/tmp/blip-instaloader-test", "ABC123.json")
          ? "private data"
          : metadataJson,
      removeDirectory: async (path) => {
        removed = path;
      },
    });

    await expect(
      provider.getMetadata({ url: "https://www.instagram.com/p/ABC123/" }),
    ).rejects.toThrow(/^instaloader returned invalid metadata JSON$/);
    expect(removed).toBe("/tmp/blip-instaloader-test");
  });

  test("writes selected metadata JSON when an output directory is provided", async () => {
    const outputDir = resolve("storage/instagram-metadata");
    let ensuredPath: string | undefined;
    let writtenPath: string | undefined;
    let writtenContents: string | undefined;
    const provider = createProvider({
      ensureDirectory: async (path) => {
        ensuredPath = path;
      },
      listDirectory: async () => ["ABC123.json"],
      readTextFile: async () => metadataJson,
      writeTextFile: async (path, contents) => {
        writtenPath = path;
        writtenContents = contents;
      },
    });

    const result = await provider.getMetadata({
      url: "https://www.instagram.com/p/ABC123/",
      outputDir,
      metadataFields: ["caption"],
    });

    const expectedPath = join(outputDir, "ABC123.json");
    expect(ensuredPath).toBe(outputDir);
    expect(writtenPath).toBe(expectedPath);
    expect(result.outputPath).toBe(expectedPath);
    expect(JSON.parse(writtenContents ?? "")).toEqual({
      caption: "Hello #Bun @openai",
    });
  });

  test("preserves existing metadata files", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "blip-instaloader-save-"));
    try {
      const path = join(outputDir, "ABC123.json");
      await Bun.write(path, "original");
      const provider = createProvider({
        listDirectory: async () => ["ABC123.json"],
      });
      await expect(
        provider.getMetadata({
          url: "https://www.instagram.com/p/ABC123/",
          outputDir,
        }),
      ).rejects.toMatchObject({ code: "EEXIST" });
      expect(await Bun.file(path).text()).toBe("original");
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  test("rejects metadata fields without metadata output", async () => {
    const provider = createProvider();

    await expect(
      provider.download({
        url: "https://www.instagram.com/p/ABC123/",
        metadataFields: ["caption"],
      }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  test("loads an existing username-bound session", async () => {
    const sessionFile = "storage/private/instagram.session";
    let args: readonly string[] = [];
    const provider = createProvider({
      fileExists: async (path) => path === resolve(sessionFile),
      listDirectory: async () => ["ABC123.jpg"],
      runProcess: async (_command, invocationArgs) => {
        args = invocationArgs;
        return successfulResult();
      },
    });

    await provider.download({
      url: "https://www.instagram.com/p/ABC123/",
      username: "person",
      sessionFile,
    });

    expect(args).toContain("--login");
    expect(args).toContain("person");
    expect(args).toContain("--sessionfile");
    expect(args).toContain(resolve(sessionFile));
  });

  test("redacts session paths from login errors", async () => {
    const sessionFile = "storage/private/instagram.session";
    const provider = createProvider({
      fileExists: async () => true,
      runProcess: async () => ({
        ...successfulResult(),
        exitCode: 3,
        stderr: `could not load ${resolve(sessionFile)}`,
      }),
    });

    try {
      await provider.download({
        url: "https://www.instagram.com/p/ABC123/",
        username: "person",
        sessionFile,
      });
      throw new Error("expected download to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(InstaloaderAuthenticationError);
      const authError = error as InstaloaderAuthenticationError;
      expect(authError.stderr).toContain("<session-file>");
      expect(authError.stderr).not.toContain(resolve(sessionFile));
    }
  });

  test("rejects profile URLs before spawning", async () => {
    let spawned = false;
    const provider = createProvider({
      runProcess: async () => {
        spawned = true;
        return successfulResult();
      },
    });

    await expect(
      provider.download({ url: "https://www.instagram.com/example/" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(spawned).toBe(false);
  });
});

const metadataJson = JSON.stringify({
  node: {
    id: "123",
    shortcode: "ABC123",
    __typename: "GraphSidecar",
    is_video: false,
    display_url: "https://example.com/cover.jpg",
    owner: { id: "42", username: "person" },
    edge_media_to_caption: {
      edges: [{ node: { text: "Hello #Bun @openai" } }],
    },
    edge_sidecar_to_children: {
      edges: [
        {
          node: {
            __typename: "GraphImage",
            is_video: false,
            display_url: "https://example.com/one.jpg",
          },
        },
        {
          node: {
            __typename: "GraphVideo",
            is_video: true,
            display_url: "https://example.com/two.jpg",
            video_url: "https://example.com/two.mp4",
          },
        },
      ],
    },
  },
});

const carouselMetadataJson = JSON.stringify({
  node: {
    __typename: "GraphSidecar",
    edge_sidecar_to_children: {
      edges: [{ node: {} }, { node: {} }, { node: {} }, { node: {} }],
    },
  },
});

function createProvider(
  overrides: Partial<{
    fileExists: (path: string) => Promise<boolean>;
    ensureDirectory: (path: string) => Promise<void>;
    listDirectory: (path: string) => Promise<string[]>;
    readTextFile: (path: string) => Promise<string>;
    writeTextFile: (path: string, contents: string) => Promise<void>;
    removeDirectory: (path: string) => Promise<void>;
    runProcess: (
      command: string,
      args: readonly string[],
      options?: { timeoutMs?: number },
    ) => Promise<ProcessResult>;
  }> = {},
): InstaloaderProvider {
  return new InstaloaderProvider(defaultInstaloaderConfig, {
    which: () => "/usr/bin/instaloader",
    ensureDirectory: overrides.ensureDirectory ?? (async () => {}),
    fileExists: overrides.fileExists ?? (async () => false),
    listDirectory: overrides.listDirectory ?? (async () => []),
    makeTemporaryDirectory: async () => "/tmp/blip-instaloader-test",
    readTextFile: overrides.readTextFile ?? (async () => metadataJson),
    writeTextFile: overrides.writeTextFile,
    removeDirectory: overrides.removeDirectory ?? (async () => {}),
    runProcess: overrides.runProcess ?? (async () => successfulResult()),
  });
}

function successfulResult(): ProcessResult {
  return {
    command: "/usr/bin/instaloader",
    args: [],
    exitCode: 0,
    stdout: "",
    stderr: "",
    durationMs: 10,
    timedOut: false,
  };
}
