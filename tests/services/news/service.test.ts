import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  NewsService,
  selectNewsProvider,
  type NewsHeadlinesResult,
  type NewsSearchResult,
} from "@src/services/news/index.ts";

const searchResult: NewsSearchResult = {
  operation: "search",
  provider: "gnews",
  query: "hello",
  articles: [],
};

const headlinesResult: NewsHeadlinesResult = {
  operation: "headlines",
  provider: "gnews",
  category: "general",
  articles: [],
};

describe("NewsService", () => {
  test("uses the configured provider for search and headlines", async () => {
    let searched = false;
    let headlines = false;
    const service = new NewsService({
      config: { apiKey: "x", timeoutMs: 1_000 },
      search: async () => {
        searched = true;
        return searchResult;
      },
      headlines: async () => {
        headlines = true;
        return headlinesResult;
      },
    });

    await expect(service.search({ query: "hello" })).resolves.toEqual(
      searchResult,
    );
    await expect(service.headlines()).resolves.toEqual(headlinesResult);
    expect(searched).toBe(true);
    expect(headlines).toBe(true);
  });

  test("writes normalized JSON and returns a resolved path", async () => {
    let written:
      | { path: string; contents: string; overwrite?: boolean }
      | undefined;
    const service = new NewsService(
      {
        config: { apiKey: "x", timeoutMs: 1_000 },
        search: async () => searchResult,
        headlines: async () => headlinesResult,
      },
      "gnews",
      async (path, contents, options) => {
        written = {
          path,
          contents: contents.toString(),
          overwrite: options?.overwrite,
        };
      },
    );

    const result = await service.headlines({
      outputPath: "storage/news/headlines.json",
      overwrite: true,
    });

    expect(result).toEqual({
      ...headlinesResult,
      outputPath: resolve("storage/news/headlines.json"),
    });
    expect(written).toEqual({
      path: resolve("storage/news/headlines.json"),
      contents: `${JSON.stringify(headlinesResult, null, 2)}\n`,
      overwrite: true,
    });
  });

  test("rejects invalid output before calling a provider", async () => {
    let called = false;
    const service = new NewsService({
      config: { apiKey: "x", timeoutMs: 1_000 },
      search: async () => {
        called = true;
        return searchResult;
      },
      headlines: async () => {
        called = true;
        return headlinesResult;
      },
    });

    await expect(
      service.search({ query: "hello", outputPath: "result.txt" }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(called).toBe(false);
  });
});

describe("selectNewsProvider", () => {
  test("uses explicit, default, or sole configured provider", () => {
    expect(selectNewsProvider("gnews", undefined, true)).toBe("gnews");
    expect(selectNewsProvider(undefined, "gnews", true)).toBe("gnews");
    expect(selectNewsProvider(undefined, undefined, true)).toBe("gnews");
  });

  test("rejects missing configuration", () => {
    expect(() => selectNewsProvider("gnews", undefined, false)).toThrow(
      "news provider is not configured: gnews",
    );
    expect(() => selectNewsProvider(undefined, undefined, false)).toThrow(
      "no news providers are configured",
    );
  });
});
