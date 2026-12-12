import { describe, expect, test } from "bun:test";

import {
  formatPdfInspection,
  formatPdfInspectionJson,
  formatPdfMetadata,
  formatPdfMetadataJson,
  parsePdfCommand,
} from "@src/interfaces/cli/commands/pdf.ts";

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

  test("parses render, inspect, validate, and metadata", () => {
    expect(
      parsePdfCommand([
        "render",
        "report.pdf",
        "--format",
        "jpeg",
        "--dpi",
        "200",
        "--quality",
        "88",
        "--pages",
        "1-3",
        "--dir",
        "pages",
      ]),
    ).toEqual({
      operation: "render",
      inputPath: "report.pdf",
      outputDir: "pages",
      format: "jpeg",
      dpi: 200,
      quality: 88,
      pages: "1-3",
    });
    expect(parsePdfCommand(["validate", "report.pdf", "--strict"])).toEqual({
      operation: "validate",
      inputPath: "report.pdf",
      strict: true,
    });
    expect(parsePdfCommand(["metadata", "report.pdf", "--json"])).toEqual({
      operation: "metadata",
      action: "read",
      inputPath: "report.pdf",
      json: true,
    });
    expect(
      parsePdfCommand([
        "metadata",
        "set",
        "report.pdf",
        "--title",
        "Quarterly report",
        "--keyword",
        "finance",
        "--keyword",
        "internal",
        "--property",
        "dept=ops",
        "--replace",
      ]),
    ).toMatchObject({
      operation: "metadata",
      action: "set",
      title: "Quarterly report",
      keywords: ["finance", "internal"],
      properties: { dept: "ops" },
      replace: true,
    });
    expect(
      parsePdfCommand([
        "metadata",
        "remove",
        "report.pdf",
        "--author",
        "--keywords",
        "--property",
        "dept",
      ]),
    ).toMatchObject({
      operation: "metadata",
      action: "remove",
      author: true,
      keywords: true,
      properties: ["dept"],
      all: false,
    });
  });

  test("parses inspect, extract, remove, reorder, and create", () => {
    expect(parsePdfCommand(["inspect", "report.pdf", "--json"])).toEqual({
      operation: "inspect",
      inputPath: "report.pdf",
      json: true,
    });
    expect(
      parsePdfCommand([
        "extract",
        "report.pdf",
        "--pages",
        "1-3,7",
        "--out",
        "selected.pdf",
      ]),
    ).toEqual({
      operation: "extract",
      inputPath: "report.pdf",
      pages: "1-3,7",
      outputPath: "selected.pdf",
      overwrite: false,
    });
    expect(
      parsePdfCommand(["remove", "report.pdf", "--pages", "2,5", "--replace"]),
    ).toMatchObject({
      operation: "remove",
      pages: "2,5",
      replace: true,
    });
    expect(
      parsePdfCommand(["reorder", "report.pdf", "--pages", "3,1,2"]),
    ).toMatchObject({
      operation: "reorder",
      pages: "3,1,2",
      replace: false,
    });
    expect(
      parsePdfCommand([
        "create",
        "cover.jpg",
        "pages/",
        "--out",
        "book.pdf",
        "--force",
      ]),
    ).toEqual({
      operation: "create",
      inputPaths: ["cover.jpg", "pages/"],
      outputPath: "book.pdf",
      overwrite: true,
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

  test("preserves input order around options and enforces operation-specific limits", () => {
    for (const operation of ["merge", "create"] as const) {
      expect(
        parsePdfCommand([operation, "b", "--out", "all.pdf", "a", "--force"]),
      ).toEqual({
        operation,
        inputPaths: ["b", "a"],
        outputPath: "all.pdf",
        overwrite: true,
      });
    }
    expect(() => parsePdfCommand(["merge", "a.pdf"])).toThrow(
      "PDF merge requires at least two input files",
    );
    expect(() =>
      parsePdfCommand(["extract", "a.pdf", "--pages", "2", "--replace"]),
    ).toThrow("--replace is not supported for PDF extract");
    expect(
      parsePdfCommand(["extract", "a.pdf", "--pages", "2"]),
    ).not.toHaveProperty("replace");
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
    expect(() => parsePdfCommand(["extract", "a.pdf"])).toThrow(
      "requires --pages",
    );
    expect(() =>
      parsePdfCommand(["extract", "a.pdf", "--pages", "1", "--replace"]),
    ).toThrow("not supported for PDF extract");
    expect(() => parsePdfCommand(["remove", "a.pdf", "--pages", ""])).toThrow(
      "--pages must not be empty",
    );
    expect(() => parsePdfCommand(["reorder", "a.pdf"])).toThrow(
      "requires --pages",
    );
    expect(() => parsePdfCommand(["create", "image.jpg"])).toThrow(
      "requires --out",
    );
    expect(() =>
      parsePdfCommand(["render", "a.pdf", "--quality", "90"]),
    ).toThrow("only with --format jpeg");
    expect(() => parsePdfCommand(["render", "a.pdf", "--dpi", "1201"])).toThrow(
      "1 to 1200",
    );
    expect(() => parsePdfCommand(["metadata", "set", "a.pdf"])).toThrow(
      "requires --title",
    );
    expect(() => parsePdfCommand(["metadata", "remove", "a.pdf"])).toThrow(
      "requires --all",
    );
    expect(() =>
      parsePdfCommand(["metadata", "remove", "a.pdf", "--all", "--title"]),
    ).toThrow("cannot be combined");
  });

  test("formats normalized PDF inspection", () => {
    const result = {
      provider: "pdfcpu" as const,
      inputPath: "/tmp/report.pdf",
      version: "1.7",
      pageCount: 3,
      pageSizes: [{ width: 612, height: 792 }],
      title: "Report",
      encrypted: false,
      linearized: true,
      bookmarks: true,
      form: false,
      signatures: false,
      keywords: ["finance"],
      properties: { dept: "ops" },
      sizeBytes: 2048,
      durationMs: 10,
    };

    expect(formatPdfInspection(result)).toContain("Pages: 3");
    expect(formatPdfInspection(result)).toContain("612×792 pt");
    expect(formatPdfInspection(result)).toContain("Title: Report");
    expect(formatPdfInspection(result)).toContain("Keywords: finance");
    expect(formatPdfMetadata(result)).toContain("dept = ops");
    expect(JSON.parse(formatPdfMetadataJson(result))).toMatchObject({
      title: "Report",
      keywords: ["finance"],
      properties: { dept: "ops" },
    });
    expect(JSON.parse(formatPdfInspectionJson(result))).toMatchObject({
      provider: "pdfcpu",
      pageCount: 3,
    });
  });
});
