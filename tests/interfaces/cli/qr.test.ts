import { describe, expect, test } from "bun:test";

import { parseQrCommand } from "@src/interfaces/cli/commands/qr.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseQrCommand", () => {
  test("defaults to terminal output", () => {
    expect(parseQrCommand(["https://example.com"])).toEqual({
      content: "https://example.com",
      outputPath: undefined,
      overwrite: false,
    });
  });

  test("parses PNG output and overwrite", () => {
    expect(
      parseQrCommand([
        "https://example.com",
        "--out",
        "storage/qr/code.png",
        "--force",
      ]),
    ).toEqual({
      content: "https://example.com",
      outputPath: "storage/qr/code.png",
      overwrite: true,
    });
  });

  test("rejects force without an output path", () => {
    expect(() => parseQrCommand(["hello", "--force"])).toThrow(
      CliUsageError,
    );
  });

  test("rejects a missing content value", () => {
    expect(() => parseQrCommand([])).toThrow(CliUsageError);
  });
});
