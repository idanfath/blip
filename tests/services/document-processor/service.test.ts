import { describe, expect, test } from "bun:test";

import {
  DocumentProcessorService,
  type CompressPdfRequest,
  type ConvertOfficeDocumentRequest,
  type CreatePdfRequest,
  type ExtractPdfRequest,
  type InspectPdfRequest,
  type MergePdfRequest,
  type RemovePdfMetadataRequest,
  type RemovePdfPagesRequest,
  type RenderPdfRequest,
  type ReorderPdfPagesRequest,
  type RotatePdfRequest,
  type SetPdfMetadataRequest,
  type SplitPdfRequest,
  type ValidatePdfRequest,
} from "@src/services/document-processor/index.ts";

describe("DocumentProcessorService", () => {
  test("routes document operations to deterministic providers", async () => {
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
      async render(request: RenderPdfRequest) {
        calls.push(`render:${request.inputPath}`);
        return {
          provider: "ghostscript" as const,
          operation: "render" as const,
          inputPath: request.inputPath,
          outputDir: "rendered",
          outputPaths: ["rendered/page-001.png"],
          format: request.format ?? ("png" as const),
          dpi: request.dpi ?? 150,
          durationMs: 1,
        };
      },
    };
    const libreoffice = {
      config: { binary: "libreoffice", timeoutMs: 1 },
      diagnose: async () => ({
        name: "libreoffice" as const,
        ok: true,
        configuredBinary: "libreoffice",
      }),
      async convertToPdf(request: ConvertOfficeDocumentRequest) {
        calls.push(`office-convert:${request.inputPath}`);
        return {
          provider: "libreoffice" as const,
          operation: "convert" as const,
          inputPath: request.inputPath,
          inputFormat: "docx" as const,
          outputPath: "report.pdf",
          format: "pdf" as const,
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
      async inspect(request: InspectPdfRequest) {
        calls.push(`inspect:${request.inputPath}`);
        return {
          provider: "pdfcpu" as const,
          inputPath: request.inputPath,
          version: "1.7",
          pageCount: 1,
          pageSizes: [{ width: 612, height: 792 }],
          encrypted: false,
          linearized: false,
          bookmarks: false,
          form: false,
          signatures: false,
          keywords: [],
          properties: {},
          sizeBytes: 10,
          durationMs: 1,
        };
      },
      async validate(request: ValidatePdfRequest) {
        calls.push(`validate:${request.mode ?? "relaxed"}`);
        return {
          provider: "pdfcpu" as const,
          operation: "validate" as const,
          inputPath: request.inputPath,
          mode: request.mode ?? ("relaxed" as const),
          valid: true as const,
          durationMs: 1,
        };
      },
      async setMetadata(request: SetPdfMetadataRequest) {
        calls.push(`metadata-set:${request.inputPath}`);
        return {
          provider: "pdfcpu" as const,
          operation: "metadata-set" as const,
          inputPath: request.inputPath,
          outputPath: "metadata.pdf",
          sizeBytes: 10,
          durationMs: 1,
        };
      },
      async removeMetadata(request: RemovePdfMetadataRequest) {
        calls.push(`metadata-remove:${request.inputPath}`);
        return {
          provider: "pdfcpu" as const,
          operation: "metadata-remove" as const,
          inputPath: request.inputPath,
          outputPath: "metadata-removed.pdf",
          sizeBytes: 10,
          durationMs: 1,
        };
      },
      async extract(request: ExtractPdfRequest) {
        calls.push(`extract:${request.pages}`);
        return pageResult("extract", request.inputPath, request.pages);
      },
      async remove(request: RemovePdfPagesRequest) {
        calls.push(`remove:${request.pages}`);
        return pageResult("remove", request.inputPath, request.pages);
      },
      async reorder(request: ReorderPdfPagesRequest) {
        calls.push(`reorder:${request.pages}`);
        return pageResult("reorder", request.inputPath, request.pages);
      },
      async create(request: CreatePdfRequest) {
        calls.push(`create:${request.inputPaths.length}`);
        return {
          provider: "pdfcpu" as const,
          operation: "create" as const,
          inputPaths: [...request.inputPaths],
          outputPath: request.outputPath,
          sizeBytes: 10,
          durationMs: 1,
        };
      },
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
      libreoffice as never,
      pdfcpu as never,
    );

    await service.compress({ inputPath: "a.pdf" });
    await service.render({ inputPath: "a.pdf" });
    await service.convertOfficeToPdf({ inputPath: "report.docx" });
    await service.inspect({ inputPath: "a.pdf" });
    await service.metadata({ inputPath: "a.pdf" });
    await service.validate({ inputPath: "a.pdf", mode: "strict" });
    await service.setMetadata({ inputPath: "a.pdf", title: "A" });
    await service.removeMetadata({ inputPath: "a.pdf", title: true });
    await service.extract({ inputPath: "a.pdf", pages: "1" });
    await service.remove({ inputPath: "a.pdf", pages: "2" });
    await service.reorder({ inputPath: "a.pdf", pages: "2,1" });
    await service.create({
      inputPaths: ["1.jpg", "2.jpg"],
      outputPath: "book.pdf",
    });
    await service.merge({
      inputPaths: ["a.pdf", "b.pdf"],
      outputPath: "c.pdf",
    });
    await service.split({ inputPath: "a.pdf" });
    await service.rotate({ inputPath: "a.pdf", degrees: 90 });

    expect(calls).toEqual([
      "compress:a.pdf",
      "render:a.pdf",
      "office-convert:report.docx",
      "inspect:a.pdf",
      "inspect:a.pdf",
      "validate:strict",
      "metadata-set:a.pdf",
      "metadata-remove:a.pdf",
      "extract:1",
      "remove:2",
      "reorder:2,1",
      "create:2",
      "merge:2",
      "split:a.pdf",
      "rotate:a.pdf",
    ]);
  });
});

function pageResult(
  operation: "extract" | "remove" | "reorder",
  inputPath: string,
  pages: string,
) {
  return {
    provider: "pdfcpu" as const,
    operation,
    inputPath,
    outputPath: `${operation}.pdf`,
    pages,
    sizeBytes: 10,
    durationMs: 1,
  };
}
