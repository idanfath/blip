import { describe, expect, test } from "bun:test";

import { parseOfficeCommand } from "@src/interfaces/cli/commands/office.ts";

describe("office command", () => {
  test("parses PDF conversion and destination safety options", () => {
    expect(
      parseOfficeCommand([
        "convert",
        "report.docx",
        "--to",
        "pdf",
        "--out",
        "final.pdf",
        "--force",
      ]),
    ).toEqual({
      operation: "convert",
      inputPath: "report.docx",
      format: "pdf",
      outputPath: "final.pdf",
      overwrite: true,
    });
  });

  test("rejects missing, unsupported, and unsafe options", () => {
    expect(() => parseOfficeCommand([])).toThrow(
      "office operation is required: convert",
    );
    expect(() => parseOfficeCommand(["render", "report.docx"])).toThrow(
      "unknown office operation",
    );
    expect(() => parseOfficeCommand(["convert", "report.docx"])).toThrow(
      "requires --to pdf",
    );
    expect(() =>
      parseOfficeCommand(["convert", "report.docx", "--to", "docx"]),
    ).toThrow("--to must be: pdf");
    expect(() =>
      parseOfficeCommand(["convert", "report.docx", "--to", "pdf", "--force"]),
    ).toThrow("--force requires --out");
  });
});
