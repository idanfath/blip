import { describe, expect, test } from "bun:test";

import {
  ParserService,
  selectParserProvider,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type MarkItDownProviderRequest,
  type PaddleOcrDocument,
  type PaddleOcrProviderRequest,
  type ParseDocumentRequest,
} from "@src/services/parser/index.ts";

const availability = {
  llamaparse: true,
  markitdown: false,
  paddleocr: false,
};

function fakeLlamaParse() {
  return {
    async parse(
      request: LlamaParseProviderRequest,
    ): Promise<LlamaParseDocument> {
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
}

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
    async parse(request: PaddleOcrProviderRequest): Promise<PaddleOcrDocument> {
      return {
        provider: "paddleocr" as const,
        inputPath: request.inputPath,
        jobId: "job",
        model: "PaddleOCR-VL-1.6",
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
        return fakeLlamaParse().parse(request);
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

  test("routes MarkItDown with only common execution fields", async () => {
    const markItDownCalls: MarkItDownProviderRequest[] = [];
    const markitdown = fakeMarkItDown();
    const markItDownParse = markitdown.parse;
    markitdown.parse = async (request) => {
      markItDownCalls.push(request);
      return markItDownParse(request);
    };
    const service = new ParserService(
      fakeLlamaParse(),
      markitdown,
      fakePaddleOcr(),
      {
        llamaparse: true,
        markitdown: true,
        paddleocr: false,
      },
    );

    await service.parse({
      inputPath: "report.docx",
      provider: "markitdown",
    });
    expect(markItDownCalls).toEqual([{ inputPath: "report.docx" }]);
  });

  test("routes PaddleOCR with only PaddleOCR execution fields", async () => {
    const paddleCalls: PaddleOcrProviderRequest[] = [];
    const paddleocr = {
      async parse(
        request: PaddleOcrProviderRequest,
      ): Promise<PaddleOcrDocument> {
        paddleCalls.push(request);
        return fakePaddleOcr().parse(request);
      },
    };
    const service = new ParserService(
      fakeLlamaParse(),
      fakeMarkItDown(),
      paddleocr,
      {
        llamaparse: true,
        markitdown: false,
        paddleocr: true,
      },
    );

    const result = await service.parse({
      inputPath: "scan.pdf",
      provider: "paddleocr",
      pages: "1-2",
      extractImages: true,
      useDocOrientationClassify: true,
      useDocUnwarping: false,
      useChartRecognition: true,
    });

    expect(result.provider).toBe("paddleocr");
    expect(paddleCalls).toEqual([
      {
        inputPath: "scan.pdf",
        pages: "1-2",
        extractImages: true,
        useDocOrientationClassify: true,
        useDocUnwarping: false,
        useChartRecognition: true,
      },
    ]);
  });

  test("rejects provider-specific options before provider selection", async () => {
    const service = new ParserService(
      fakeLlamaParse(),
      fakeMarkItDown(),
      fakePaddleOcr(),
      { llamaparse: false, markitdown: false, paddleocr: false },
      "paddleocr",
    );

    await expect(
      service.parse({
        inputPath: "report.pdf",
        tier: "agentic",
      } as unknown as ParseDocumentRequest),
    ).rejects.toThrow(
      "LlamaParse options require explicit provider llamaparse",
    );

    await expect(
      service.parse({
        inputPath: "report.pdf",
        useChartRecognition: false,
      } as unknown as ParseDocumentRequest),
    ).rejects.toThrow("PaddleOCR options require explicit provider paddleocr");

    await expect(
      service.parse({
        inputPath: "report.pdf",
        provider: "llamaparse",
        useDocUnwarping: true,
      } as unknown as ParseDocumentRequest),
    ).rejects.toThrow("PaddleOCR options require explicit provider paddleocr");

    await expect(
      service.parse({
        inputPath: "report.pdf",
        provider: "paddleocr",
        prompt: "Preserve headings",
      } as unknown as ParseDocumentRequest),
    ).rejects.toThrow(
      "LlamaParse options require explicit provider llamaparse",
    );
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
      useDocOrientationClassify: true,
      useDocUnwarping: true,
      useChartRecognition: false,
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
  test("only checks MarkItDown availability when needed", () => {
    let checks = 0;
    const configured = {
      ...availability,
      get markitdown() {
        checks++;
        return false;
      },
    };

    expect(selectParserProvider("llamaparse", "markitdown", configured)).toBe(
      "llamaparse",
    );
    expect(selectParserProvider(undefined, "llamaparse", configured)).toBe(
      "llamaparse",
    );
    expect(checks).toBe(0);
    expect(selectParserProvider(undefined, undefined, configured)).toBe(
      "llamaparse",
    );
    expect(checks).toBe(1);
  });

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
    expect(() => selectParserProvider("paddleocr", undefined, none)).toThrow(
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
