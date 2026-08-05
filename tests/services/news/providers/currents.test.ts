import { describe, expect, test } from "bun:test";

import { CurrentsProvider } from "@src/services/news/index.ts";

describe("CurrentsProvider", () => {
  test("searches with V2 parameters and normalizes articles", async () => {
    let requestUrl: URL | undefined;
    const provider = new CurrentsProvider(
      { apiKey: "currents-key", timeoutMs: 1_000 },
      async (input, init) => {
        requestUrl = new URL(input.toString());
        expect(new Headers(init?.headers).get("authorization")).toBe(
          "Bearer currents-key",
        );
        return Response.json({
          status: "ok",
          page: 1,
          news: [
            {
              id: "article-1",
              title: "Chip demand rises",
              description: "Quarterly demand increased",
              url: "https://www.example.com/business/chips",
              author: "Market Desk",
              image: "https://example.com/chips.jpg",
              language: "en",
              category: ["science_technology", "economy_business_finance"],
              published: "2026-03-24 12:05:00 +0000",
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: "chips",
      maxResults: 5,
      language: "EN",
      country: "US",
    });

    expect(requestUrl?.pathname).toBe("/v2/search");
    expect(requestUrl?.searchParams.get("keywords")).toBe("chips");
    expect(requestUrl?.searchParams.get("page_size")).toBe("5");
    expect(requestUrl?.searchParams.get("language")).toBe("en");
    expect(requestUrl?.searchParams.get("country")).toBe("us");
    expect(result).toEqual({
      operation: "search",
      provider: "currents",
      query: "chips",
      articles: [
        {
          providerArticleId: "article-1",
          title: "Chip demand rises",
          description: "Quarterly demand increased",
          url: "https://www.example.com/business/chips",
          imageUrl: "https://example.com/chips.jpg",
          publishedAt: "2026-03-24T12:05:00.000Z",
          language: "en",
          authors: ["Market Desk"],
          categories: [
            "science_technology",
            "economy_business_finance",
          ],
          source: {
            name: "example.com",
            url: "https://www.example.com",
          },
          position: 1,
        },
      ],
    });
  });

  test("maps supported headline categories", async () => {
    let requestUrl: URL | undefined;
    const provider = new CurrentsProvider(
      { apiKey: "x", timeoutMs: 1_000 },
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json({ status: "ok", page: 1, news: [] });
      },
    );

    await expect(
      provider.headlines({ category: "technology", maxResults: 3 }),
    ).resolves.toEqual({
      operation: "headlines",
      provider: "currents",
      category: "technology",
      articles: [],
    });
    expect(requestUrl?.pathname).toBe("/v2/latest-news");
    expect(requestUrl?.searchParams.get("category")).toBe(
      "science_technology",
    );
  });

  test("rejects unsupported common options before fetching", async () => {
    let called = false;
    const provider = new CurrentsProvider(
      { apiKey: "x", timeoutMs: 1_000 },
      async () => {
        called = true;
        return Response.json({ status: "ok", news: [] });
      },
    );

    await expect(
      provider.search({ query: "ai", sortBy: "relevance" }),
    ).rejects.toThrow("Currents news search does not support sorting");
    await expect(
      provider.headlines({ query: "ai" }),
    ).rejects.toThrow("Currents headlines do not support a query");
    await expect(
      provider.headlines({ category: "world" }),
    ).rejects.toThrow("Currents headlines do not support the world category");
    expect(called).toBe(false);
  });
});


test("maps supported search date ranges and rejects search fields", async () => {
  let requestUrl: URL | undefined;
  let calls = 0;
  const provider = new CurrentsProvider(
    { apiKey: "x", timeoutMs: 1_000 },
    async (input) => {
      calls += 1;
      requestUrl = new URL(input.toString());
      return Response.json({ status: "ok", news: [] });
    },
  );

  await provider.search({
    query: "ai",
    from: "2026-08-01",
    to: "2026-08-03T12:30:00+08:00",
  });

  expect(requestUrl?.searchParams.get("start_date")).toBe(
    "2026-08-01T00:00:00.000Z",
  );
  expect(requestUrl?.searchParams.get("end_date")).toBe(
    "2026-08-03T04:30:00.000Z",
  );

  await expect(
    provider.search({ query: "ai", searchFields: ["title"] }),
  ).rejects.toThrow("Currents news search does not support search fields");
  expect(calls).toBe(1);
});
