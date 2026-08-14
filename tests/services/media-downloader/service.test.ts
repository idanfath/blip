import { describe, expect, test } from "bun:test";

import {
  defaultAria2cConfig,
  defaultBtchConfig,
  defaultInstaloaderConfig,
  defaultTikwmConfig,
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

  test("forwards automatic item selection to supported social posts", async () => {
    const itemSelection = [
      { start: 1, end: 1 },
      { start: 3, end: 4 },
    ];
    const itemExclusion = [{ start: 3, end: 3 }];

    for (const [url, expectedProvider] of [
      ["https://www.instagram.com/p/ABC123/", "instaloader"],
      ["https://www.threads.com/@person/post/ABC123", "btch"],
      ["https://www.tiktok.com/@person/photo/7673483174386846984", "tikwm"],
    ] as const) {
      const calls: string[] = [];
      const requests: unknown[] = [];
      const service = createService(calls, requests);

      await service.download({
        url,
        provider: "auto",
        itemSelection,
        itemExclusion,
      });

      expect(calls).toEqual([expectedProvider]);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        url,
        itemSelection,
        itemExclusion,
      });
    }
  });

  test("rejects automatic item selection for unsupported downloads", async () => {
    const calls: string[] = [];
    const service = createService(calls);

    for (const url of [
      "https://www.youtube.com/watch?v=video",
      "https://www.xiaohongshu.com/explore/ABC123",
      "https://example.com/file.zip",
    ]) {
      await expect(
        service.download({
          url,
          provider: "auto",
          itemExclusion: [{ start: 1, end: 1 }],
        }),
      ).rejects.toThrow(
        "item selection is supported only for Instagram, Threads, and TikTok photo downloads",
      );
    }

    expect(calls).toEqual([]);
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

  test("routes TikTok post and short URLs to TikWM", async () => {
    for (const url of [
      "https://www.tiktok.com/@person/video/7673182947079474454",
      "https://www.tiktok.com/@person/photo/7673483174386846984",
      "https://vm.tiktok.com/ZMexample/",
    ]) {
      const calls: string[] = [];
      const service = createService(calls);
      const result = await service.download({ url, provider: "auto" });

      expect(result.provider).toBe("tikwm");
      expect(calls).toEqual(["tikwm"]);
    }
  });

  test("does not fall back after an automatic TikWM failure", async () => {
    const calls: string[] = [];
    const service = createService(calls, [], new Error("TikWM unavailable"));

    await expect(
      service.download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        provider: "auto",
      }),
    ).rejects.toThrow("TikWM unavailable");
    expect(calls).toEqual(["tikwm"]);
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
    expect(
      selectDownloadProvider({
        url: "https://example.com/file.zip",
        provider: "tikwm",
      }),
    ).toBe("tikwm");
  });
});

function createService(
  calls: string[],
  requests: unknown[] = [],
  tikwmError?: Error,
): MediaDownloaderService {
  return new MediaDownloaderService(
    {
      config: defaultAria2cConfig,
      diagnose: async () => ({
        name: "aria2c",
        ok: true,
        configuredBinary: "aria2c",
      }),
      download: async (request) => {
        calls.push("aria2c");
        requests.push(request);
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
      download: async (request) => {
        calls.push("yt-dlp");
        requests.push(request);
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
      download: async (request) => {
        calls.push("instaloader");
        requests.push(request);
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
      download: async (request) => {
        calls.push("btch");
        requests.push(request);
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
          media: [{ type: "image", url: "https://example.com/post.jpg" }],
        },
        durationMs: 1,
      }),
    },
    {
      config: defaultTikwmConfig,
      download: async (request) => {
        calls.push("tikwm");
        requests.push(request);
        if (tikwmError) throw tikwmError;
        return {
          provider: "tikwm",
          outputDir: "/downloads",
          outputPaths: ["/downloads/post.mp4"],
          durationMs: 1,
        };
      },
      getMetadata: async () => ({
        provider: "tikwm",
        metadata: {
          platform: "tiktok",
          postId: "1",
          mediaType: "video",
          isStory: false,
          images: [],
          video: { standardUrl: "https://example.com/post.mp4" },
        },
        durationMs: 1,
      }),
    },
  );
}
