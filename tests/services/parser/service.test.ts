import { describe, expect, test } from "bun:test";

import {
  ParserService,
  selectParserProvider,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type MarkItDownProviderRequest,
  type ParseDocumentRequest,
  type PaddleOcrProviderRequest,
} from "@src/services/parser/index.ts";

const availability = {
  llamaparse: true,
  markitdown: false,
  paddleocr: false,
};

function fakeMarkItDown() {
  return {
    async parse(request: MarkItDownProviderRequest) {
      return {
        provider: "markitdown" as const,
        inputPath: request.inputPath,
        pages: [],
        markdown: "parsed",
        text: "parsed",
        durationMs: 1,
      };
    },
    async diagnose() {
      return {
        name: "markitdown" as const,
        ok: true,
        configuredBinary: "markitdown",
      };
    },
  };
}

function fakePaddleOcr() {
  return {
    async parse(request: PaddleOcrProviderRequest) {
      return {
        provider: "paddleocr" as const,
        inputPath: request.inputPath,
        jobId: "job",
        model: request.model ?? ("PaddleOCR-VL-1.5" as const),
        pages: [],
        markdown: "parsed",
        text: "parsed",
        durationMs: 1,
      };
    },
  };
}

describe("ParserService", () => {
  test("routes parsing with only LlamaParse execution fields", async () => {
    const calls: LlamaParseProviderRequest[] = [];
    const llamaparse = {
      async parse(
        request: LlamaParseProviderRequest,
      ): Promise<LlamaParseDocument> {
        calls.push(request);
        return {
          provider: "llamaparse" as const,
          inputPath: request.inputPath,
          jobId: "job",
          tier: request.tier ?? ("fast" as const),
          version: request.version ?? "latest",
          pages: [],
          markdown: "parsed",
          text: "parsed",
          durationMs: 1,
        };
      },
    };
    const service = new ParserService(
      llamaparse,
      fakeMarkItDown(),
      fakePaddleOcr(),
      availability,
    );

    const result = await service.parse({ inputPath: "report.pdf" });
    await service.parse({
      inputPath: "contract.pdf",
      provider: "llamaparse",
      pages: "1-3",
      tier: "agentic",
      version: "latest",
      prompt: "Preserve headings",
    });

    expect(result.provider).toBe("llamaparse");
    expect(calls).toEqual([
      { inputPath: "report.pdf" },
      {
        inputPath: "contract.pdf",
        pages: "1-3",
        tier: "agentic",
        version: "latest",
        prompt: "Preserve headings",
      },
    ]);
  });

  test("routes MarkItDown and PaddleOCR with narrow execution fields", async () => {
    const markItDownCalls: MarkItDownProviderRequest[] = [];
    const paddleCalls: PaddleOcrProviderRequest[] = [];
    const llamaparse = {
      async parse(
        request: LlamaParseProviderRequest,
      ): Promise<LlamaParseDocument> {
        return {
          provider: "llamaparse",
          inputPath: request.inputPath,
          jobId: "job",
          tier: "fast",
          version: "latest",
          pages: [],
          markdown: "parsed",
          text: "parsed",
          durationMs: 1,
        };
      },
    };
    const markitdown = fakeMarkItDown();
    const markItDownParse = markitdown.parse;
    markitdown.parse = async (request) => {
      markItDownCalls.push(request);
      return markItDownParse(request);
    };
    const paddleocr = fakePaddleOcr();
    const paddleParse = paddleocr.parse;
    paddleocr.parse = async (request) => {
      paddleCalls.push(request);
      return paddleParse(request);
    };
    const service = new ParserService(llamaparse, markitdown, paddleocr, {
      llamaparse: true,
      markitdown: true,
      paddleocr: true,
    });

    await service.parse({
      inputPath: "report.docx",
      provider: "markitdown",
    });
    await service.parse({
      inputPath: "scan.pdf",
      provider: "paddleocr",
      pages: "1-2",
      model: "PaddleOCR-VL",
    });

    expect(markItDownCalls).toEqual([{ inputPath: "report.docx" }]);
    expect(paddleCalls).toEqual([
      { inputPath: "scan.pdf", pages: "1-2", model: "PaddleOCR-VL" },
    ]);
  });

  test("discriminates automatic and provider-specific requests", () => {
    const automatic: ParseDocumentRequest = { inputPath: "report.pdf" };
    const llamaparse: ParseDocumentRequest = {
      inputPath: "report.pdf",
      provider: "llamaparse",
      tier: "agentic",
      version: "latest",
      prompt: "Preserve headings",
    };
    const markitdown: ParseDocumentRequest = {
      inputPath: "report.docx",
      provider: "markitdown",
    };
    const paddleocr: ParseDocumentRequest = {
      inputPath: "scan.pdf",
      provider: "paddleocr",
      model: "PP-StructureV3",
    };

    // @ts-expect-error provider-specific controls require explicit selection
    const invalid: ParseDocumentRequest = {
      inputPath: "report.pdf",
      tier: "agentic",
    };

    expect([
      automatic,
      llamaparse,
      markitdown,
      paddleocr,
      invalid,
    ]).toHaveLength(5);
  });
});

describe("selectParserProvider", () => {
  test("selects explicit, default, and sole configured providers", () => {
    expect(selectParserProvider("llamaparse", undefined, availability)).toBe(
      "llamaparse",
    );
    expect(selectParserProvider(undefined, "llamaparse", availability)).toBe(
      "llamaparse",
    );
    expect(selectParserProvider(undefined, undefined, availability)).toBe(
      "llamaparse",
    );
  });

  test("rejects unavailable parsing", () => {
    const none = { llamaparse: false, markitdown: false, paddleocr: false };
    expect(() => selectParserProvider("llamaparse", undefined, none)).toThrow(
      "not configured",
    );
    expect(() => selectParserProvider(undefined, undefined, none)).toThrow(
      "no parser providers are configured",
    );
  });

  test("rejects ambiguous automatic selection", () => {
    expect(() =>
      selectParserProvider(undefined, undefined, {
        llamaparse: true,
        markitdown: true,
        paddleocr: false,
      }),
    ).toThrow("multiple parser providers are configured");
  });
});
