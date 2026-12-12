import { describe, expect, test } from "bun:test";

import { defaultGNewsConfig, GNewsProvider } from "@src/services/news/index.ts";

describe("GNewsProvider", () => {
  test("searches news with header authentication and normalizes articles", async () => {
    let invocation:
      | { input: string; method?: string; apiKey?: string }
      | undefined;
    const provider = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async (input, init) => {
        const headers = new Headers(init?.headers);
        invocation = {
          input: input.toString(),
          method: init?.method,
          apiKey: headers.get("x-api-key") ?? undefined,
        };
        return Response.json({
          totalArticles: 20,
          articles: [
            {
              id: "article-1",
              title: " Example headline ",
              description: " Summary ",
              content: "not normalized",
              url: "https://example.com/article",
              image: "https://example.com/image.jpg",
              publishedAt: "2026-08-03T10:00:00Z",
              lang: "en",
              source: {
                id: "source-1",
                name: " Example News ",
                url: "https://example.com",
                country: "us",
              },
            },
            {
              title: "unsafe",
              url: "file:///private/article",
              source: { name: "Private" },
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: " example topic ",
      maxResults: 5,
      language: "EN",
      country: "US",
      sortBy: "relevance",
    });

    expect(invocation).toEqual({
      input:
        "https://gnews.io/api/v4/search?q=example+topic&max=5&sortby=relevance&lang=en&country=us",
      method: "GET",
      apiKey: "x",
    });
    expect(result).toEqual({
      operation: "search",
      provider: "gnews",
      query: "example topic",
      totalCount: 20,
      articles: [
        {
          providerArticleId: "article-1",
          title: "Example headline",
          url: "https://example.com/article",
          description: "Summary",
          imageUrl: "https://example.com/image.jpg",
          publishedAt: "2026-08-03T10:00:00Z",
          language: "en",
          source: {
            id: "source-1",
            name: "Example News",
            url: "https://example.com/",
            countryCode: "us",
          },
          position: 1,
        },
      ],
    });
  });

  test("gets categorized headlines with an optional query", async () => {
    let input: string | undefined;
    const provider = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async (value) => {
        input = value.toString();
        return Response.json({
          articles: [
            {
              title: "Technology headline",
              url: "https://example.com/technology",
              publishedAt: "2026-08-03T09:00:00Z",
              source: { name: "Publisher" },
            },
          ],
        });
      },
    );

    const result = await provider.headlines({
      category: "technology",
      query: "AI",
      maxResults: 3,
      language: "id",
      country: "id",
    });

    expect(input).toBe(
      "https://gnews.io/api/v4/top-headlines?category=technology&max=3&lang=id&country=id&q=AI",
    );
    expect(result).toMatchObject({
      operation: "headlines",
      provider: "gnews",
      category: "technology",
      query: "AI",
      articles: [
        {
          title: "Technology headline",
          position: 1,
          source: { name: "Publisher" },
        },
      ],
    });
  });

  test("validates requests before fetching and requires configuration", async () => {
    let fetched = false;
    const provider = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async () => {
        fetched = true;
        return Response.json({ articles: [] });
      },
    );

    await expect(provider.search({ query: "   " })).rejects.toBeInstanceOf(
      TypeError,
    );
    await expect(
      provider.headlines({ maxResults: 101 }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(fetched).toBe(false);

    const unconfigured = new GNewsProvider(defaultGNewsConfig);
    await expect(unconfigured.search({ query: "hello" })).rejects.toThrow(
      "GNews API key is not configured",
    );
  });

  test("maps provider errors without exposing response bodies", async () => {
    const quota = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async () => new Response("private body", { status: 403 }),
    );
    await expect(quota.search({ query: "hello" })).rejects.toThrow(
      "GNews daily quota was reached",
    );

    const malformed = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async () => Response.json({ articles: null }),
    );
    await expect(malformed.headlines({})).rejects.toThrow(
      "GNews returned an invalid response",
    );
  });
});

describe("GNews search filters", () => {
  test("maps normalized dates and selected search fields", async () => {
    let input: string | undefined;
    const provider = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async (value) => {
        input = value.toString();
        return Response.json({ articles: [] });
      },
    );

    await provider.search({
      query: "AI regulation",
      from: "2026-08-01",
      to: "2026-08-03",
      searchFields: ["title", "description"],
    });

    if (!input) throw new Error("missing GNews request");
    const url = new URL(input);
    expect(url.searchParams.get("from")).toBe("2026-08-01T00:00:00.000Z");
    expect(url.searchParams.get("to")).toBe("2026-08-03T23:59:59.999Z");
    expect(url.searchParams.get("in")).toBe("title,description");
  });

  test("rejects invalid and reversed date ranges before fetching", async () => {
    let called = false;
    const provider = new GNewsProvider(
      { ...defaultGNewsConfig, apiKey: "x" },
      async () => {
        called = true;
        return Response.json({ articles: [] });
      },
    );

    await expect(
      provider.search({ query: "AI", from: "2026-02-30" }),
    ).rejects.toThrow("news from must be YYYY-MM-DD or an ISO 8601 timestamp");
    await expect(
      provider.search({
        query: "AI",
        from: "2026-08-04",
        to: "2026-08-03",
      }),
    ).rejects.toThrow("news from date must not be later than news to date");
    expect(called).toBe(false);
  });
});
