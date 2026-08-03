import { describe, expect, test } from "bun:test";

import { parseDownloadRequest } from "@src/interfaces/cli/commands/download.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseDownloadRequest", () => {
  test("parses an automatic download", () => {
    expect(
      parseDownloadRequest([
        "https://example.com/file.zip",
        "--dir",
        "storage/files",
      ]),
    ).toEqual({
      url: "https://example.com/file.zip",
      outputDir: "storage/files",
      provider: "auto",
    });
  });

  test("parses aria2c literal output names", () => {
    expect(
      parseDownloadRequest([
        "https://example.com/file.zip",
        "--provider",
        "aria2c",
        "--out",
        "file.zip",
      ]),
    ).toEqual({
      url: "https://example.com/file.zip",
      outputDir: undefined,
      provider: "aria2c",
      fileName: "file.zip",
    });
  });

  test("parses yt-dlp output templates", () => {
    expect(
      parseDownloadRequest([
        "https://www.youtube.com/watch?v=video",
        "--provider",
        "yt-dlp",
        "--template",
        "%(title)s.%(ext)s",
      ]),
    ).toEqual({
      url: "https://www.youtube.com/watch?v=video",
      outputDir: undefined,
      provider: "yt-dlp",
      outputTemplate: "%(title)s.%(ext)s",
    });
  });

  test("rejects provider-specific naming in automatic mode", () => {
    expect(() =>
      parseDownloadRequest([
        "https://example.com/file.zip",
        "--out",
        "file.zip",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects a missing URL", () => {
    expect(() => parseDownloadRequest([])).toThrow(CliUsageError);
  });
});
