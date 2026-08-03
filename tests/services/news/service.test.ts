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

describe("news result deduplication", () => {
  test("collapses repeated publisher-section copies and preserves first rank", async () => {
    const duplicateResult: NewsSearchResult = {
      operation: "search",
      provider: "gnews",
      query: "latest ai news",
      totalCount: 4_618,
      articles: [
        {
          title: "China's workers losing jobs due to rapid AI rollout",
          url: "https://example.com/national/ai-rollout",
          publishedAt: "2026-08-02T09:54:17Z",
          source: { name: "Lokmat Times", url: "https://example.com" },
          position: 1,
        },
        {
          title: "China’s workers losing jobs due to rapid AI rollout",
          url: "https://example.com/technology/ai-rollout",
          publishedAt: "2026-08-02T09:54:17.000Z",
          source: { name: "Lokmat Times", url: "https://example.com/" },
          position: 2,
        },
        {
          title: "A different article",
          url: "https://example.com/technology/different",
          publishedAt: "2026-08-02T10:00:00Z",
          source: { name: "Lokmat Times", url: "https://example.com" },
          position: 3,
        },
      ],
    };
    const service = new NewsService({
      config: { apiKey: "x", timeoutMs: 1_000 },
      search: async () => duplicateResult,
      headlines: async () => headlinesResult,
    });

    const result = await service.search({ query: "latest ai news" });

    expect(result.totalCount).toBe(4_618);
    expect(result.articles).toEqual([
      {
        title: "China's workers losing jobs due to rapid AI rollout",
        url: "https://example.com/national/ai-rollout",
        publishedAt: "2026-08-02T09:54:17Z",
        source: { name: "Lokmat Times", url: "https://example.com" },
        position: 1,
      },
      {
        title: "A different article",
        url: "https://example.com/technology/different",
        publishedAt: "2026-08-02T10:00:00Z",
        source: { name: "Lokmat Times", url: "https://example.com" },
        position: 2,
      },
    ]);
  });

  test("keeps matching titles from different sources or publication times", async () => {
    const distinctResult: NewsHeadlinesResult = {
      operation: "headlines",
      provider: "gnews",
      category: "technology",
      articles: [
        {
          title: "Shared headline",
          url: "https://one.example/article",
          publishedAt: "2026-08-02T09:00:00Z",
          source: { name: "Publisher One" },
          position: 1,
        },
        {
          title: "Shared headline",
          url: "https://two.example/article",
          publishedAt: "2026-08-02T09:00:00Z",
          source: { name: "Publisher Two" },
          position: 2,
        },
        {
          title: "Shared headline",
          url: "https://one.example/update",
          publishedAt: "2026-08-02T10:00:00Z",
          source: { name: "Publisher One" },
          position: 3,
        },
      ],
    };
    const service = new NewsService({
      config: { apiKey: "x", timeoutMs: 1_000 },
      search: async () => searchResult,
      headlines: async () => distinctResult,
    });

    const result = await service.headlines({ category: "technology" });

    expect(result.articles).toHaveLength(3);
  });

  test("deduplicates before writing JSON", async () => {
    let contents = "";
    const duplicateResult: NewsSearchResult = {
      operation: "search",
      provider: "gnews",
      query: "hello",
      articles: [
        {
          title: "Repeated",
          url: "https://example.com/a",
          source: { name: "Example" },
          position: 1,
        },
        {
          title: "Repeated",
          url: "https://example.com/b",
          source: { name: "Example" },
          position: 2,
        },
      ],
    };
    const service = new NewsService(
      {
        config: { apiKey: "x", timeoutMs: 1_000 },
        search: async () => duplicateResult,
        headlines: async () => headlinesResult,
      },
      "gnews",
      async (_path, value) => {
        contents = value.toString();
      },
    );

    const result = await service.search({
      query: "hello",
      outputPath: "storage/news/result.json",
    });

    expect(result.articles).toHaveLength(1);
    expect(JSON.parse(contents).articles).toHaveLength(1);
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
