import { describe, expect, test } from "bun:test";

import {
  defaultAria2cConfig,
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
    },
  );
}
