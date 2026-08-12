import { describe, expect, test } from "bun:test";

import {
  DocumentProcessorService,
  type CompressPdfRequest,
  type MergePdfRequest,
  type RotatePdfRequest,
  type SplitPdfRequest,
} from "@src/services/document-processor/index.ts";

describe("DocumentProcessorService", () => {
  test("routes compression to Ghostscript and edits to pdfcpu", async () => {
    const calls: string[] = [];
    const ghostscript = {
      config: { binary: "gs", timeoutMs: 1 },
      diagnose: async () => ({
        name: "ghostscript" as const,
        ok: true,
        configuredBinary: "gs",
      }),
      async compress(request: CompressPdfRequest) {
        calls.push(`compress:${request.inputPath}`);
        return {
          provider: "ghostscript" as const,
          operation: "compress" as const,
          inputPath: request.inputPath,
          outputPath: "compressed.pdf",
          level: request.level ?? ("balanced" as const),
          inputSizeBytes: 20,
          sizeBytes: 10,
          durationMs: 1,
        };
      },
    };
    const pdfcpu = {
      config: { binary: "pdfcpu", timeoutMs: 1 },
      diagnose: async () => ({
        name: "pdfcpu" as const,
        ok: true,
        configuredBinary: "pdfcpu",
      }),
      async merge(request: MergePdfRequest) {
        calls.push(`merge:${request.inputPaths.length}`);
        return {
          provider: "pdfcpu" as const,
          operation: "merge" as const,
          inputPaths: [...request.inputPaths],
          outputPath: request.outputPath,
          sizeBytes: 10,
          durationMs: 1,
        };
      },
      async split(request: SplitPdfRequest) {
        calls.push(`split:${request.inputPath}`);
        return {
          provider: "pdfcpu" as const,
          operation: "split" as const,
          inputPath: request.inputPath,
          outputDir: "parts",
          outputPaths: ["parts/1.pdf"],
          span: request.span ?? 1,
          durationMs: 1,
        };
      },
      async rotate(request: RotatePdfRequest) {
        calls.push(`rotate:${request.inputPath}`);
        return {
          provider: "pdfcpu" as const,
          operation: "rotate" as const,
          inputPath: request.inputPath,
          outputPath: "rotated.pdf",
          degrees: request.degrees,
          sizeBytes: 10,
          durationMs: 1,
        };
      },
    };
    const service = new DocumentProcessorService(
      ghostscript as never,
      pdfcpu as never,
    );

    await service.compress({ inputPath: "a.pdf" });
    await service.merge({
      inputPaths: ["a.pdf", "b.pdf"],
      outputPath: "c.pdf",
    });
    await service.split({ inputPath: "a.pdf" });
    await service.rotate({ inputPath: "a.pdf", degrees: 90 });

    expect(calls).toEqual([
      "compress:a.pdf",
      "merge:2",
      "split:a.pdf",
      "rotate:a.pdf",
    ]);
  });
});
