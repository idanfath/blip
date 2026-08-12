import { describe, expect, test } from "bun:test";

import {
  ParserService,
  selectParserProvider,
  type ParseDocumentRequest,
} from "@src/services/parser/index.ts";

describe("ParserService", () => {
  test("routes parsing to the configured LlamaParse provider", async () => {
    const calls: ParseDocumentRequest[] = [];
    const llamaparse = {
      config: { apiKey: "key" },
      async parse(request: ParseDocumentRequest) {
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
    const service = new ParserService(llamaparse as never);

    const result = await service.parse({ inputPath: "report.pdf" });

    expect(result.provider).toBe("llamaparse");
    expect(calls).toEqual([
      { inputPath: "report.pdf", provider: "llamaparse" },
    ]);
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
