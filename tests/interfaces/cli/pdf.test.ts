import { describe, expect, test } from "bun:test";

import { parsePdfCommand } from "@src/interfaces/cli/commands/pdf.ts";

describe("pdf command", () => {
  test("parses compression and destination safety options", () => {
    expect(
      parsePdfCommand([
        "compress",
        "report.pdf",
        "--level",
        "strong",
        "--out",
        "small.pdf",
        "--force",
      ]),
    ).toEqual({
      operation: "compress",
      inputPath: "report.pdf",
      level: "strong",
      outputPath: "small.pdf",
      overwrite: true,
      replace: false,
    });
    expect(parsePdfCommand(["compress", "report.pdf"])).toMatchObject({
      level: "balanced",
    });
  });

  test("parses merge, split, and rotate", () => {
    expect(
      parsePdfCommand(["merge", "a.pdf", "b.pdf", "--out", "merged.pdf"]),
    ).toEqual({
      operation: "merge",
      inputPaths: ["a.pdf", "b.pdf"],
      outputPath: "merged.pdf",
      overwrite: false,
    });
    expect(
      parsePdfCommand(["split", "report.pdf", "--span", "5", "--dir", "parts"]),
    ).toEqual({
      operation: "split",
      inputPath: "report.pdf",
      outputDir: "parts",
      span: 5,
    });
    expect(
      parsePdfCommand([
        "rotate",
        "scan.pdf",
        "--degrees",
        "-90",
        "--pages",
        "1-3,5",
        "--replace",
      ]),
    ).toEqual({
      operation: "rotate",
      inputPath: "scan.pdf",
      degrees: -90,
      pages: "1-3,5",
      overwrite: false,
      replace: true,
    });
  });

  test("rejects invalid or unsafe combinations", () => {
    expect(() => parsePdfCommand([])).toThrow("PDF operation is required");
    expect(() => parsePdfCommand(["merge", "a.pdf", "--out", "x.pdf"])).toThrow(
      "at least two",
    );
    expect(() => parsePdfCommand(["merge", "a.pdf", "b.pdf"])).toThrow(
      "requires --out",
    );
    expect(() => parsePdfCommand(["split", "a.pdf", "--span", "0"])).toThrow(
      "positive integer",
    );
    expect(() =>
      parsePdfCommand(["rotate", "a.pdf", "--degrees", "45"]),
    ).toThrow("multiple of 90");
    expect(() =>
      parsePdfCommand(["compress", "a.pdf", "--out", "b.pdf", "--replace"]),
    ).toThrow("cannot be combined");
    expect(() => parsePdfCommand(["compress", "a.pdf", "--force"])).toThrow(
      "--force requires --out",
    );
  });
});
