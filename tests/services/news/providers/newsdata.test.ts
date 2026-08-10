import { describe, expect, test } from "bun:test";

import { NewsDataProvider } from "@src/services/news/index.ts";

describe("NewsDataProvider", () => {
  test("searches the latest endpoint and normalizes articles", async () => {
    let requestUrl: URL | undefined;
    const provider = new NewsDataProvider(
      { apiKey: "newsdata-key", timeoutMs: 1_000 },
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json({
          status: "success",
          totalResults: 42,
          results: [
            {
              article_id: "article-1",
              title: "Regional technology update",
              link: "https://publisher.example/story",
              description: "A regional report",
              creator: ["Reporter One", "Reporter Two"],
              image_url: "https://publisher.example/image.jpg",
              pubDate: "2026-06-05 08:42:00",
              language: "english",
              category: ["technology", "top"],
              source_id: "publisher",
              source_name: "Publisher News",
              source_url: "https://publisher.example",
            },
          ],
          nextPage: "next-token",
        });
      },
    );

    const result = await provider.search({
      query: "technology",
      maxResults: 10,
      country: "ID",
      language: "EN",
    });

    expect(requestUrl?.pathname).toBe("/api/1/latest");
    expect(requestUrl?.searchParams.get("apikey")).toBe("newsdata-key");
    expect(requestUrl?.searchParams.get("q")).toBe("technology");
    expect(requestUrl?.searchParams.get("size")).toBe("10");
    expect(requestUrl?.searchParams.get("country")).toBe("id");
    expect(requestUrl?.searchParams.get("language")).toBe("en");
    expect(result).toEqual({
      operation: "search",
      provider: "newsdata",
      query: "technology",
      totalCount: 42,
      articles: [
        {
          providerArticleId: "article-1",
          title: "Regional technology update",
          url: "https://publisher.example/story",
          description: "A regional report",
          imageUrl: "https://publisher.example/image.jpg",
          publishedAt: "2026-06-05T08:42:00.000Z",
          language: "english",
          authors: ["Reporter One", "Reporter Two"],
          categories: ["technology", "top"],
          source: {
            id: "publisher",
            name: "Publisher News",
            url: "https://publisher.example/",
          },
          position: 1,
        },
      ],
    });
  });

  test("maps all common headline fields", async () => {
    let requestUrl: URL | undefined;
    const provider = new NewsDataProvider(
      { apiKey: "x", timeoutMs: 1_000 },
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json({
          status: "success",
          totalResults: 0,
          results: [],
        });
      },
    );

    await expect(
      provider.headlines({
        category: "nation",
        query: "election",
        maxResults: 4,
      }),
    ).resolves.toEqual({
      operation: "headlines",
      provider: "newsdata",
      category: "nation",
      query: "election",
      totalCount: 0,
      articles: [],
    });
    expect(requestUrl?.searchParams.get("category")).toBe("domestic");
    expect(requestUrl?.searchParams.get("q")).toBe("election");
    expect(requestUrl?.searchParams.get("size")).toBe("4");
  });

  test("rejects unsupported sorting before exposing the API key", async () => {
    let called = false;
    const provider = new NewsDataProvider(
      { apiKey: "secret-value", timeoutMs: 1_000 },
      async () => {
        called = true;
        return Response.json({ status: "success", results: [] });
      },
    );

    await expect(
      provider.search({ query: "ai", sortBy: "publishedAt" }),
    ).rejects.toThrow("NewsData news search does not support sorting");
    expect(called).toBe(false);
  });
});

test("rejects date ranges and search fields before fetching", async () => {
  let called = false;
  const provider = new NewsDataProvider(
    { apiKey: "x", timeoutMs: 1_000 },
    async () => {
      called = true;
      return Response.json({ status: "success", results: [] });
    },
  );

  await expect(
    provider.search({ query: "ai", from: "2026-08-01" }),
  ).rejects.toThrow("NewsData news search does not support date ranges");
  await expect(
    provider.search({ query: "ai", searchFields: ["title"] }),
  ).rejects.toThrow("NewsData news search does not support search fields");
  expect(called).toBe(false);
});
