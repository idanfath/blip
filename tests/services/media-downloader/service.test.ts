import { describe, expect, test } from "bun:test";

import {
  defaultAria2cConfig,
  defaultBtchConfig,
  defaultInstaloaderConfig,
  defaultYtDlpConfig,
  MediaDownloaderService,
  selectDownloadProvider,
} from "@src/services/media-downloader/index.ts";

describe("MediaDownloaderService", () => {
  test("routes YouTube video URLs to yt-dlp", async () => {
    const calls: string[] = [];
    const service = createService(calls);

    const result = await service.download({
      url: "https://www.youtube.com/watch?v=video",
      provider: "auto",
    });

    expect(result.provider).toBe("yt-dlp");
    expect(calls).toEqual(["yt-dlp"]);
  });

  test("routes Instagram posts to Instaloader", async () => {
    const calls: string[] = [];
    const service = createService(calls);

    const result = await service.download({
      url: "https://www.instagram.com/p/ABC123/",
      provider: "auto",
    });

    expect(result.provider).toBe("instaloader");
    expect(calls).toEqual(["instaloader"]);
  });

  test("routes BTCH-supported URLs to BTCH", async () => {
    for (const url of [
      "https://www.threads.com/@person/post/ABC123",
      "https://www.xiaohongshu.com/explore/ABC123",
      "https://open.spotify.com/track/ABC123",
    ]) {
      const calls: string[] = [];
      const service = createService(calls);
      const result = await service.download({ url, provider: "auto" });

      expect(result.provider).toBe("btch");
      expect(calls).toEqual(["btch"]);
    }
  });

  test("routes ordinary URLs to aria2c", async () => {
    const calls: string[] = [];
    const service = createService(calls);

    const result = await service.download({
      url: "https://example.com/file.zip",
      provider: "auto",
    });

    expect(result.provider).toBe("aria2c");
    expect(calls).toEqual(["aria2c"]);
  });

  test("explicit provider overrides URL inference", () => {
    expect(
      selectDownloadProvider({
        url: "https://www.youtube.com/watch?v=video",
        provider: "aria2c",
      }),
    ).toBe("aria2c");
    expect(
      selectDownloadProvider({
        url: "https://example.com/file.zip",
        provider: "yt-dlp",
      }),
    ).toBe("yt-dlp");
    expect(
      selectDownloadProvider({
        url: "https://example.com/file.zip",
        provider: "instaloader",
      }),
    ).toBe("instaloader");
    expect(
      selectDownloadProvider({
        url: "https://example.com/file.zip",
        provider: "btch",
      }),
    ).toBe("btch");
  });
});

function createService(calls: string[]): MediaDownloaderService {
  return new MediaDownloaderService(
    {
      config: defaultAria2cConfig,
      diagnose: async () => ({
        name: "aria2c",
        ok: true,
        configuredBinary: "aria2c",
      }),
      download: async () => {
        calls.push("aria2c");
        return {
          provider: "aria2c",
          outputDir: "/downloads",
          durationMs: 1,
        };
      },
    },
    {
      config: defaultYtDlpConfig,
      diagnose: async () => ({
        name: "yt-dlp",
        ok: true,
        configuredBinary: "yt-dlp",
        warnings: [],
      }),
      download: async () => {
        calls.push("yt-dlp");
        return {
          provider: "yt-dlp",
          outputDir: "/downloads",
          outputPaths: ["/downloads/video.webm"],
          durationMs: 1,
        };
      },
      getMetadata: async () => ({
        provider: "yt-dlp",
        metadata: {},
        durationMs: 1,
      }),
    },
    {
      config: defaultInstaloaderConfig,
      diagnose: async () => ({
        name: "instaloader",
        ok: true,
        configuredBinary: "instaloader",
        warnings: [],
      }),
      download: async () => {
        calls.push("instaloader");
        return {
          provider: "instaloader",
          outputDir: "/downloads",
          outputPaths: ["/downloads/post.jpg"],
          durationMs: 1,
        };
      },
      getMetadata: async () => ({
        provider: "instaloader",
        metadata: {},
        durationMs: 1,
      }),
    },
    {
      config: defaultBtchConfig,
      download: async () => {
        calls.push("btch");
        return {
          provider: "btch",
          platform: "threads",
          outputDir: "/downloads",
          outputPaths: ["/downloads/post.jpg"],
          durationMs: 1,
        };
      },
      getMetadata: async () => ({
        provider: "btch",
        platform: "threads",
        metadata: {
          platform: "threads",
          type: "image",
          image: "https://example.com/post.jpg",
          media: [
            { type: "image", url: "https://example.com/post.jpg" },
          ],
        },
        durationMs: 1,
      }),
    },
  );
}
