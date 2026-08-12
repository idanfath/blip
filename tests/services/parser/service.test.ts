import { describe, expect, test } from "bun:test";

import {
  ParserService,
  selectParserProvider,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type ParseDocumentRequest,
} from "@src/services/parser/index.ts";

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
    const service = new ParserService(llamaparse, true);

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

  test("discriminates automatic and LlamaParse requests", () => {
    const automatic: ParseDocumentRequest = { inputPath: "report.pdf" };
    const llamaparse: ParseDocumentRequest = {
      inputPath: "report.pdf",
      provider: "llamaparse",
      tier: "agentic",
      version: "latest",
      prompt: "Preserve headings",
    };

    // @ts-expect-error provider-specific controls require explicit selection
    const invalid: ParseDocumentRequest = {
      inputPath: "report.pdf",
      tier: "agentic",
    };

    expect([automatic, llamaparse, invalid]).toHaveLength(3);
  });
});

describe("selectParserProvider", () => {
  test("selects explicit, default, and sole configured providers", () => {
    expect(selectParserProvider("llamaparse", undefined, true)).toBe(
      "llamaparse",
    );
    expect(selectParserProvider(undefined, "llamaparse", true)).toBe(
      "llamaparse",
    );
    expect(selectParserProvider(undefined, undefined, true)).toBe("llamaparse");
  });

  test("rejects unavailable parsing", () => {
    expect(() => selectParserProvider("llamaparse", undefined, false)).toThrow(
      "not configured",
    );
    expect(() => selectParserProvider(undefined, undefined, false)).toThrow(
      "no parser providers are configured",
    );
  });
});
