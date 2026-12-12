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

function unavailableProvider() {
  return {
    config: { timeoutMs: 1_000 },
    search: async () => {
      throw new Error("unexpected");
    },
  };
}

describe("SearchService", () => {
  test("ignores whitespace-only keys for automatic and explicit selection", async () => {
    const blank = {
      ...unavailableProvider(),
      config: { apiKey: " \t ", timeoutMs: 1_000 },
    };
    const service = new SearchService(blank, blank, blank);

    await expect(service.search({ query: "hello" })).rejects.toThrow(
      "no search providers are configured",
    );
    await expect(
      service.search({ query: "hello", provider: "exa" }),
    ).rejects.toThrow("search provider is not configured: exa");
  });

  test("caches canonical search inputs and refreshes explicitly", async () => {
    let calls = 0;
    const entries = new Map<string, unknown>();
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown): void {
        entries.set(`${namespace}:${key}`, value);
      },
    };
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async (request) => {
          calls += 1;
          return {
            ...serperResult,
            query: request.query,
          };
        },
      },
      unavailableProvider(),
      unavailableProvider(),
      undefined,
      undefined,
      { cache, cacheTtlMs: 300_000 },
    );

    const first = await service.search({ query: " hello " });
    const cached = await service.search({ query: "hello", maxResults: 5 });
    await service.search({ query: "hello", maxResults: 6 });
    const refreshed = await service.search({
      query: "hello",
      maxResults: 5,
      fresh: true,
    });

    expect(first.query).toBe("hello");
    expect(cached).toEqual(first);
    expect(refreshed).toEqual(first);
    expect(calls).toBe(3);
  });

  test("uses the sole configured provider", async () => {
    let serperCalled = false;
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => {
          serperCalled = true;
          return serperResult;
        },
      },
      unavailableProvider(),
      unavailableProvider(),
    );

    await expect(service.search({ query: "hello" })).resolves.toEqual(
      serperResult,
    );
    expect(serperCalled).toBe(true);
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
      unavailableProvider(),
      "serper",
    );

    await expect(
      service.search({ query: "hello", provider: "tavily" }),
    ).rejects.toThrow("Tavily failed");
    expect(tavilyCalled).toBe(true);
    expect(serperCalled).toBe(false);
  });

  test("forwards Exa-specific search controls", async () => {
    let request: unknown;
    const exaResult: SearchResult = {
      provider: "exa",
      query: "hello",
      results: [],
    };
    const service = new SearchService(
      unavailableProvider(),
      unavailableProvider(),
      {
        config: { apiKey: "exa-key", timeoutMs: 1_000 },
        search: async (value) => {
          request = value;
          return exaResult;
        },
      },
    );

    await expect(
      service.search({
        query: "hello",
        provider: "exa",
        searchType: "instant",
        category: "news",
        country: "id",
      }),
    ).resolves.toEqual(exaResult);
    expect(request).toEqual({
      query: "hello",
      maxResults: 5,
      signal: undefined,
      searchType: "instant",
      category: "news",
      country: "ID",
    });
  });

  test("rejects Exa-specific controls for other providers", async () => {
    const service = new SearchService(
      {
        config: { apiKey: "serper-key", timeoutMs: 1_000 },
        search: async () => serperResult,
      },
      unavailableProvider(),
      unavailableProvider(),
    );

    await expect(
      service.search({ query: "hello", provider: "serper", country: "id" }),
    ).rejects.toThrow("search type, category, and country require Exa");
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
      unavailableProvider(),
      unavailableProvider(),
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
      unavailableProvider(),
      unavailableProvider(),
    );

    await expect(
      service.search({ query: "hello", outputPath: "result.txt" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(searched).toBe(false);
  });
});

describe("selectSearchProvider", () => {
  test("uses a configured default", () => {
    expect(selectSearchProvider(undefined, "exa", true, true, true)).toBe(
      "exa",
    );
  });

  test("uses the sole configured provider", () => {
    expect(selectSearchProvider(undefined, undefined, false, false, true)).toBe(
      "exa",
    );
  });

  test("rejects ambiguous, absent, and unconfigured selection", () => {
    expect(() =>
      selectSearchProvider(undefined, undefined, true, true, false),
    ).toThrow("multiple search providers are configured");
    expect(() =>
      selectSearchProvider(undefined, undefined, false, false, false),
    ).toThrow("no search providers are configured");
    expect(() =>
      selectSearchProvider("exa", undefined, true, false, false),
    ).toThrow("search provider is not configured: exa");
  });
});
