import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  NewsService,
  selectNewsProvider,
  type NewsHeadlinesResult,
  type NewsProvider,
  type NewsSearchResult,
  type ProviderNewsHeadlinesRequest,
  type ProviderNewsSearchRequest,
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

function createCapability(
  provider: NewsProvider,
  apiKey?: string,
  overrides: Partial<{
    search: (request: ProviderNewsSearchRequest) => Promise<NewsSearchResult>;
    headlines: (
      request: ProviderNewsHeadlinesRequest,
    ) => Promise<NewsHeadlinesResult>;
  }> = {},
) {
  return {
    config: { apiKey, timeoutMs: 1_000 },
    search:
      overrides.search ??
      (async () => ({
        operation: "search" as const,
        provider,
        query: "hello",
        articles: [],
      })),
    headlines:
      overrides.headlines ??
      (async () => ({
        operation: "headlines" as const,
        provider,
        category: "general" as const,
        articles: [],
      })),
  };
}

function createGNewsService(
  overrides: Partial<{
    search: (request: ProviderNewsSearchRequest) => Promise<NewsSearchResult>;
    headlines: (
      request: ProviderNewsHeadlinesRequest,
    ) => Promise<NewsHeadlinesResult>;
  }> = {},
  outputWriter?: ConstructorParameters<typeof NewsService>[4],
  defaults: { language?: string; country?: string } = {},
) {
  return new NewsService(
    createCapability("gnews", "x", overrides),
    createCapability("currents"),
    createCapability("newsdata"),
    undefined,
    outputWriter,
    defaults.language,
    defaults.country,
  );
}

describe("NewsService", () => {
  test("caches canonical search and headline inputs and refreshes explicitly", async () => {
    let searchCalls = 0;
    let headlineCalls = 0;
    const entries = new Map<string, unknown>();
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown): void {
        entries.set(`${namespace}:${key}`, value);
      },
    };
    const service = new NewsService(
      createCapability("gnews", "g", {
        search: async () => {
          searchCalls += 1;
          return searchResult;
        },
        headlines: async () => {
          headlineCalls += 1;
          return headlinesResult;
        },
      }),
      createCapability("currents"),
      createCapability("newsdata"),
      undefined,
      undefined,
      undefined,
      undefined,
      { cache, cacheTtlMs: 300_000 },
    );

    const firstSearch = await service.search({
      query: " hello ",
      from: "2026-08-01",
      to: "2026-08-03",
    });
    const cachedSearch = await service.search({
      query: "hello",
      maxResults: 10,
      from: "2026-08-01T00:00:00.000Z",
      to: "2026-08-03T23:59:59.999Z",
    });
    await service.search({ query: "hello", maxResults: 11 });
    await service.search({ query: "hello", fresh: true });

    const firstHeadlines = await service.headlines();
    const cachedHeadlines = await service.headlines({
      category: "general",
      maxResults: 10,
    });
    await service.headlines({ category: "general", fresh: true });

    expect(cachedSearch).toEqual(firstSearch);
    expect(cachedHeadlines).toEqual(firstHeadlines);
    expect(searchCalls).toBe(3);
    expect(headlineCalls).toBe(2);
  });

  test("selects and exposes each configured provider", async () => {
    const service = new NewsService(
      createCapability("gnews", "g"),
      createCapability("currents", "c"),
      createCapability("newsdata", "n"),
      "currents",
    );

    await expect(service.search({ query: "hello" })).resolves.toMatchObject({
      provider: "currents",
    });
    await expect(
      service.headlines({ provider: "newsdata" }),
    ).resolves.toMatchObject({ provider: "newsdata" });
    expect(service.gnews.config.apiKey).toBe("g");
    expect(service.currents.config.apiKey).toBe("c");
    expect(service.newsdata.config.apiKey).toBe("n");
  });

  test("applies language and country defaults with request overrides", async () => {
    const searchRequests: ProviderNewsSearchRequest[] = [];
    const headlineRequests: ProviderNewsHeadlinesRequest[] = [];
    const service = createGNewsService(
      {
        search: async (request) => {
          searchRequests.push(request);
          return searchResult;
        },
        headlines: async (request) => {
          headlineRequests.push(request);
          return headlinesResult;
        },
      },
      undefined,
      { language: "id", country: "id" },
    );

    await service.search({ query: "hello" });
    await service.headlines();
    await service.search({ query: "hello", language: "en", country: "us" });

    expect(searchRequests[0]).toMatchObject({ language: "id", country: "id" });
    expect(headlineRequests[0]).toMatchObject({
      language: "id",
      country: "id",
    });
    expect(searchRequests[1]).toMatchObject({ language: "en", country: "us" });
  });

  test("writes normalized JSON and returns a resolved path", async () => {
    let written:
      | { path: string; contents: string; overwrite?: boolean }
      | undefined;
    const service = createGNewsService(
      {
        search: async () => searchResult,
        headlines: async () => headlinesResult,
      },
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
    const service = createGNewsService({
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
    const service = createGNewsService({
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
    const service = createGNewsService({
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
    const service = createGNewsService(
      {
        search: async () => duplicateResult,
        headlines: async () => headlinesResult,
      },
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
  const none = { gnews: false, currents: false, newsdata: false };

  test("uses explicit, default, or sole configured provider", () => {
    expect(
      selectNewsProvider("currents", undefined, {
        ...none,
        currents: true,
      }),
    ).toBe("currents");
    expect(
      selectNewsProvider(undefined, "newsdata", {
        ...none,
        newsdata: true,
      }),
    ).toBe("newsdata");
    expect(
      selectNewsProvider(undefined, undefined, {
        ...none,
        gnews: true,
      }),
    ).toBe("gnews");
  });

  test("rejects missing or ambiguous configuration", () => {
    expect(() => selectNewsProvider("newsdata", undefined, none)).toThrow(
      "news provider is not configured: newsdata",
    );
    expect(() => selectNewsProvider(undefined, undefined, none)).toThrow(
      "no news providers are configured",
    );
    expect(() =>
      selectNewsProvider(undefined, undefined, {
        gnews: true,
        currents: true,
        newsdata: false,
      }),
    ).toThrow("multiple news providers are configured");
  });
});

test("forwards search date ranges and search fields", async () => {
  let received: ProviderNewsSearchRequest | undefined;
  const service = createGNewsService({
    search: async (request) => {
      received = request;
      return searchResult;
    },
  });

  await service.search({
    query: "hello",
    from: "2026-08-01",
    to: "2026-08-03",
    searchFields: ["title", "description"],
  });

  expect(received).toMatchObject({
    from: "2026-08-01",
    to: "2026-08-03",
    searchFields: ["title", "description"],
  });
});
