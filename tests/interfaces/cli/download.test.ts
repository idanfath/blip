import { describe, expect, test } from "bun:test";

import { parseDownloadCommand } from "@src/interfaces/cli/commands/download.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseDownloadCommand", () => {
  test("uses the last provider and metadata fields, preserving field order", () => {
    const url = "https://www.youtube.com/watch?v=video";
    expect(
      parseDownloadCommand([
        url,
        "--provider",
        "instaloader",
        "--meta",
        "shortcode",
        "--meta",
        " comments,title, comments, ,id ",
        "--comment-limit",
        "3",
        "--comments",
        "--metadata-only",
        "--provider",
        "yt-dlp",
      ]),
    ).toStrictEqual({
      action: "metadata",
      provider: "yt-dlp",
      request: {
        url,
        outputDir: undefined,
        metadataFields: ["comments", "title", "id"],
        includeComments: true,
        commentLimit: 3,
        cookiesFile: undefined,
      },
    });
  });

  test("keeps both item filters on supported downloads", () => {
    for (const provider of ["auto", "instaloader", "btch", "tikwm"]) {
      const command = parseDownloadCommand([
        "https://example.com/post",
        "--exclude-items",
        "2",
        "--items",
        "1-4",
        "--provider",
        provider,
      ]);
      expect(command).toMatchObject({
        action: "download",
        request: {
          provider,
          itemSelection: [{ start: 1, end: 4 }],
          itemExclusion: [{ start: 2, end: 2 }],
        },
      });
    }
  });

  test.each([
    [
      "auto",
      ["--out", "a"],
      "provider-specific options require an explicit provider",
    ],
    [
      "aria2c",
      ["--with-metadata"],
      "metadata and provider options are not supported by aria2c",
    ],
    [
      "yt-dlp",
      ["--comment-limit", "2", "--music"],
      "--comment-limit requires --comments",
    ],
    [
      "yt-dlp",
      ["--metadata-only", "--meta", "media", "--resolution", "720"],
      "unknown yt-dlp metadata field: media",
    ],
    [
      "yt-dlp",
      ["--metadata-only", "--template", "a"],
      "--metadata-only does not accept --template or --resolution",
    ],
    [
      "instaloader",
      ["--with-metadata", "--meta", "formats"],
      "unknown Instaloader metadata field: formats",
    ],
    [
      "btch",
      ["--music", "--cookies-file", "a"],
      "yt-dlp options require --provider yt-dlp",
    ],
    [
      "btch",
      ["--with-metadata", "--meta", "title", "--music"],
      "TikWM options require --provider tikwm",
    ],
    [
      "tikwm",
      ["--username", "person", "--session-file", "a"],
      "--username and --session-file require --provider instaloader",
    ],
  ] as const)(
    "reports the first incompatible option for %s %j",
    (provider, options, message) => {
      expect(() =>
        parseDownloadCommand([
          "https://example.com/post",
          "--provider",
          provider,
          ...options,
        ]),
      ).toThrow(new CliUsageError(message));
    },
  );

  test("rejects a missing directory before a metadata-only flag", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=ABC123",
        "--provider",
        "yt-dlp",
        "--dir",
        "--metadata-only",
      ]),
    ).toThrow("--dir requires a value");
  });

  test("parses an automatic download", () => {
    expect(
      parseDownloadCommand([
        "https://example.com/file.zip",
        "--dir",
        "storage/files",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://example.com/file.zip",
        outputDir: "storage/files",
        provider: "auto",
      },
    });
  });

  test("parses automatic media item selection", () => {
    expect(
      parseDownloadCommand([
        "https://www.instagram.com/p/ABC123/",
        "--items",
        "1,3-5",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.instagram.com/p/ABC123/",
        outputDir: undefined,
        provider: "auto",
        itemSelection: [
          { start: 1, end: 1 },
          { start: 3, end: 5 },
        ],
      },
    });
  });

  test("parses automatic media item exclusion", () => {
    expect(
      parseDownloadCommand([
        "https://www.threads.com/@person/post/ABC123",
        "--exclude-items",
        "2,4-5",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.threads.com/@person/post/ABC123",
        outputDir: undefined,
        provider: "auto",
        itemExclusion: [
          { start: 2, end: 2 },
          { start: 4, end: 5 },
        ],
      },
    });
  });

  test("parses aria2c literal output names", () => {
    expect(
      parseDownloadCommand([
        "https://example.com/file.zip",
        "--provider",
        "aria2c",
        "--out",
        "file.zip",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://example.com/file.zip",
        outputDir: undefined,
        provider: "aria2c",
        fileName: "file.zip",
      },
    });
  });

  test("parses yt-dlp downloads with metadata", () => {
    expect(
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--template",
        "%(title)s.%(ext)s",
        "--resolution",
        "720",
        "--with-metadata",
        "--meta",
        "title,uploader",
        "--comments",
        "--comment-limit",
        "25",
        "--cookies-file",
        "storage/private/cookies.txt",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.youtube.com/watch?v=video",
        outputDir: undefined,
        provider: "yt-dlp",
        outputTemplate: "%(title)s.%(ext)s",
        maxResolution: 720,
        writeMetadata: true,
        metadataFields: ["title", "uploader"],
        includeComments: true,
        commentLimit: 25,
        cookiesFile: "storage/private/cookies.txt",
      },
    });
  });

  test("parses yt-dlp metadata-only extraction with an output directory", () => {
    expect(
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--metadata-only",
        "--dir",
        "storage/metadata",
        "--meta",
        "id,title,formats",
      ]),
    ).toEqual({
      action: "metadata",
      provider: "yt-dlp",
      request: {
        url: "https://www.youtube.com/watch?v=video",
        outputDir: "storage/metadata",
        metadataFields: ["id", "title", "formats"],
        includeComments: false,
        commentLimit: undefined,
        cookiesFile: undefined,
      },
    });
  });

  test("parses BTCH downloads with metadata", () => {
    expect(
      parseDownloadCommand([
        "https://www.threads.com/@person/post/ABC123",
        "--provider",
        "btch",
        "--with-metadata",
        "--dir",
        "storage/btch",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.threads.com/@person/post/ABC123",
        outputDir: "storage/btch",
        provider: "btch",
        writeMetadata: true,
      },
    });
  });

  test("parses BTCH metadata-only extraction", () => {
    expect(
      parseDownloadCommand([
        "https://open.spotify.com/track/ABC123",
        "--provider",
        "btch",
        "--metadata-only",
      ]),
    ).toEqual({
      action: "metadata",
      provider: "btch",
      request: {
        url: "https://open.spotify.com/track/ABC123",
        outputDir: undefined,
      },
    });
  });

  test("parses TikWM video quality, music, and metadata options", () => {
    expect(
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--quality",
        "watermarked",
        "--music",
        "--with-metadata",
        "--dir",
        "storage/tiktok",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir: "storage/tiktok",
        provider: "tikwm",
        videoQuality: "watermarked",
        writeMetadata: true,
        downloadMusic: true,
        musicOnly: false,
      },
    });
  });

  test("parses TikWM music-only and metadata-only operations", () => {
    expect(
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--music-only",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir: undefined,
        provider: "tikwm",
        videoQuality: undefined,
        writeMetadata: false,
        downloadMusic: false,
        musicOnly: true,
      },
    });

    expect(
      parseDownloadCommand([
        "https://www.tiktok.com/@person/photo/7673483174386846984",
        "--provider",
        "tikwm",
        "--metadata-only",
        "--dir",
        "storage/metadata",
      ]),
    ).toEqual({
      action: "metadata",
      provider: "tikwm",
      request: {
        url: "https://www.tiktok.com/@person/photo/7673483174386846984",
        outputDir: "storage/metadata",
      },
    });
  });

  test("parses Instaloader downloads with an existing session", () => {
    expect(
      parseDownloadCommand([
        "https://www.instagram.com/p/ABC123/",
        "--provider",
        "instaloader",
        "--dir",
        "storage/instagram",
        "--with-metadata",
        "--meta",
        "shortcode,caption,media",
        "--username",
        "person",
        "--session-file",
        "storage/private/instagram.session",
      ]),
    ).toEqual({
      action: "download",
      request: {
        url: "https://www.instagram.com/p/ABC123/",
        outputDir: "storage/instagram",
        provider: "instaloader",
        writeMetadata: true,
        metadataFields: ["shortcode", "caption", "media"],
        username: "person",
        sessionFile: "storage/private/instagram.session",
      },
    });
  });

  test("parses Instaloader metadata-only extraction with an output directory", () => {
    expect(
      parseDownloadCommand([
        "https://www.instagram.com/reel/ABC123/",
        "--provider",
        "instaloader",
        "--metadata-only",
        "--dir",
        "storage/instagram-metadata",
        "--meta",
        "shortcode,ownerUsername,mediaCount",
      ]),
    ).toEqual({
      action: "metadata",
      provider: "instaloader",
      request: {
        url: "https://www.instagram.com/reel/ABC123/",
        outputDir: "storage/instagram-metadata",
        metadataFields: ["shortcode", "ownerUsername", "mediaCount"],
        username: undefined,
        sessionFile: undefined,
      },
    });
  });

  test("rejects provider-specific options in automatic mode", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--metadata-only",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects invalid or unsupported media item selection", () => {
    for (const value of ["", "0", "3-1", "1,,3", "1-", "1,!3"]) {
      expect(() =>
        parseDownloadCommand([
          "https://www.instagram.com/p/ABC123/",
          "--items",
          value,
        ]),
      ).toThrow(CliUsageError);
    }

    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--items",
        "1",
      ]),
    ).toThrow(
      "--items and --exclude-items are supported only by Instagram, Threads, and TikTok photo downloads",
    );
    expect(() =>
      parseDownloadCommand([
        "https://www.instagram.com/p/ABC123/",
        "--provider",
        "instaloader",
        "--metadata-only",
        "--items",
        "1",
      ]),
    ).toThrow(
      "--items and --exclude-items cannot be used with --metadata-only",
    );
    expect(() =>
      parseDownloadCommand([
        "https://www.threads.com/@person/post/ABC123",
        "--exclude-items",
        "!3",
      ]),
    ).toThrow(
      "--exclude-items must use positive item numbers or ranges like 1,3-5",
    );
  });

  test("rejects comments without metadata output", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--comments",
      ]),
    ).toThrow(CliUsageError);
  });

  test("requires --comments when selecting comments", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--metadata-only",
        "--meta",
        "title,comments",
      ]),
    ).toThrow(CliUsageError);
  });

  test("requires Instaloader username and session together", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.instagram.com/p/ABC123/",
        "--provider",
        "instaloader",
        "--username",
        "person",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects provider-specific metadata fields", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.instagram.com/p/ABC123/",
        "--provider",
        "instaloader",
        "--metadata-only",
        "--meta",
        "title,formats",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects BTCH metadata field selection", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.xiaohongshu.com/explore/ABC123",
        "--provider",
        "btch",
        "--metadata-only",
        "--meta",
        "title",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects incompatible TikWM options", () => {
    expect(() =>
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--quality",
        "ultra",
      ]),
    ).toThrow("--quality must be one of: hd, standard, watermarked");

    expect(() =>
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--music",
        "--music-only",
      ]),
    ).toThrow("--music and --music-only cannot be used together");

    expect(() =>
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--metadata-only",
        "--music",
      ]),
    ).toThrow("--metadata-only does not accept");

    expect(() =>
      parseDownloadCommand([
        "https://www.tiktok.com/@person/video/7673182947079474454",
        "--provider",
        "tikwm",
        "--quality",
        "hd",
        "--music-only",
      ]),
    ).toThrow("--quality cannot be used with --music-only");

    expect(() =>
      parseDownloadCommand([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--music",
      ]),
    ).toThrow("TikWM options require --provider tikwm");

    expect(() =>
      parseDownloadCommand([
        "https://www.tiktok.com/@person/photo/7673483174386846984",
        "--provider",
        "tikwm",
        "--metadata-only",
        "--meta",
        "title",
      ]),
    ).toThrow("--meta is not supported by TikWM");
  });

  test("rejects a missing URL", () => {
    expect(() => parseDownloadCommand([])).toThrow(CliUsageError);
  });
});
