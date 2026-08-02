import { describe, expect, test } from "bun:test";

import { parseDownloadRequest } from "@src/interfaces/cli/commands/download.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseDownloadRequest", () => {
  test("parses the URL and output options", () => {
    expect(
      parseDownloadRequest([
        "https://example.com/file.zip",
        "--dir",
        "storage/files",
        "--out",
        "file.zip",
      ]),
    ).toEqual({
      url: "https://example.com/file.zip",
      outputDir: "storage/files",
      fileName: "file.zip",
    });
  });

  test("rejects a missing URL", () => {
    expect(() => parseDownloadRequest([])).toThrow(CliUsageError);
  });
});
