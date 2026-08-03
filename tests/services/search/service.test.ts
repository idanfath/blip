import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  SearchService,
  selectSearchProvider,
  type SearchResult,
} from "@src/services/search/index.ts";

const serperResult: SearchResult = {
  provider: "serper",
  query: "hello",
  results: [
    {
      title: "Example",
      url: "https://example.com/",
      snippet: "Result",
      position: 1,
    },
  ],
};

describe("SearchService", () => {
  test("uses the sole configured provider", async () => {
    let serperCalled = false;
    let tavilyCalled = false;
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => {
          serperCalled = true;
          return serperResult;
        },
      },
      {
        config: { timeoutMs: 1_000 },
        search: async () => {
          tavilyCalled = true;
          throw new Error("unexpected");
        },
      },
    );

    await expect(service.search({ query: "hello" })).resolves.toEqual(
      serperResult,
    );
    expect(serperCalled).toBe(true);
    expect(tavilyCalled).toBe(false);
  });

  test("explicit selection wins and provider failures do not fall back", async () => {
    let serperCalled = false;
    let tavilyCalled = false;
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => {
          serperCalled = true;
          return serperResult;
        },
      },
      {
        config: { apiKey: "tavily-key", timeoutMs: 1_000 },
        search: async () => {
          tavilyCalled = true;
          throw new Error("Tavily failed");
        },
      },
      "serper",
    );

    await expect(
      service.search({ query: "hello", provider: "tavily" }),
    ).rejects.toThrow("Tavily failed");
    expect(tavilyCalled).toBe(true);
    expect(serperCalled).toBe(false);
  });

  test("writes normalized JSON and returns the resolved path", async () => {
    let written:
      | {
          path: string;
          contents: string;
          overwrite?: boolean;
        }
      | undefined;
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => serperResult,
      },
      {
        config: { timeoutMs: 1_000 },
        search: async () => {
          throw new Error("unexpected");
        },
      },
      undefined,
      async (path, contents, options) => {
        written = {
          path,
          contents: contents.toString(),
          overwrite: options?.overwrite,
        };
      },
    );

    const result = await service.search({
      query: "hello",
      outputPath: "storage/search/result.json",
      overwrite: true,
    });

    expect(result).toEqual({
      ...serperResult,
      outputPath: resolve("storage/search/result.json"),
    });
    expect(written).toEqual({
      path: resolve("storage/search/result.json"),
      contents: `${JSON.stringify(serperResult, null, 2)}\n`,
      overwrite: true,
    });
  });

  test("rejects invalid output paths before searching", async () => {
    let searched = false;
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => {
          searched = true;
          return serperResult;
        },
      },
      {
        config: { timeoutMs: 1_000 },
        search: async () => {
          throw new Error("unexpected");
        },
      },
    );

    await expect(
      service.search({ query: "hello", outputPath: "result.txt" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(searched).toBe(false);
  });
});

describe("selectSearchProvider", () => {
  test("uses a configured default", () => {
    expect(selectSearchProvider(undefined, "tavily", true, true)).toBe(
      "tavily",
    );
  });

  test("rejects ambiguous, absent, and unconfigured selection", () => {
    expect(() =>
      selectSearchProvider(undefined, undefined, true, true),
    ).toThrow("multiple search providers are configured");
    expect(() =>
      selectSearchProvider(undefined, undefined, false, false),
    ).toThrow("no search providers are configured");
    expect(() =>
      selectSearchProvider("tavily", undefined, true, false),
    ).toThrow("search provider is not configured: tavily");
  });
});
