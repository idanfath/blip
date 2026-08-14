import { describe, expect, test } from "bun:test";

import {
  ParserService,
  selectParserProvider,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type MarkItDownProviderRequest,
  type ParseDocumentRequest,
} from "@src/services/parser/index.ts";

const availability = {
  llamaparse: true,
  markitdown: false,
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
    const service = new ParserService(llamaparse, markitdown, {
      llamaparse: true,
      markitdown: true,
    });

    await service.parse({
      inputPath: "report.docx",
      provider: "markitdown",
    });
    expect(markItDownCalls).toEqual([{ inputPath: "report.docx" }]);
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
    // @ts-expect-error provider-specific controls require explicit selection
    const invalid: ParseDocumentRequest = {
      inputPath: "report.pdf",
      tier: "agentic",
    };

    expect([automatic, llamaparse, markitdown, invalid]).toHaveLength(4);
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
    const none = { llamaparse: false, markitdown: false };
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
      }),
    ).toThrow("multiple parser providers are configured");
  });
});
