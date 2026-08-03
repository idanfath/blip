import { describe, expect, test } from "bun:test";

import {
  defaultTavilyConfig,
  TavilyProvider,
} from "@src/services/search/index.ts";

describe("TavilyProvider", () => {
  test("posts a deterministic basic search and normalizes results", async () => {
    let invocation:
      | {
          input: string;
          method?: string;
          authorization?: string;
          contentType?: string;
          body?: string;
        }
      | undefined;
    const provider = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey: "tavily-secret" },
      async (input, init) => {
        const headers = new Headers(init?.headers);
        invocation = {
          input: input.toString(),
          method: init?.method,
          authorization: headers.get("authorization") ?? undefined,
          contentType: headers.get("content-type") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          query: "latest Bun release",
          results: [
            {
              title: " Bun ",
              url: "https://bun.sh/blog/release",
              content: " Release notes ",
              score: 0.91,
            },
            {
              title: "unsafe",
              url: "javascript:alert(1)",
              content: "skip",
              score: 1,
            },
            {
              title: "GitHub",
              url: "https://github.com/oven-sh/bun",
              content: "Repository",
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: " latest Bun release ",
      maxResults: 2,
    });

    expect(invocation).toEqual({
      input: "https://api.tavily.com/search",
      method: "POST",
      authorization: "Bearer tavily-secret",
      contentType: "application/json",
      body: JSON.stringify({
        query: "latest Bun release",
        max_results: 2,
        search_depth: "basic",
        topic: "general",
        include_answer: false,
        include_raw_content: false,
        include_images: false,
        auto_parameters: false,
      }),
    });
    expect(result).toEqual({
      provider: "tavily",
      query: "latest Bun release",
      results: [
        {
          title: "Bun",
          url: "https://bun.sh/blog/release",
          snippet: "Release notes",
          position: 1,
          score: 0.91,
        },
        {
          title: "GitHub",
          url: "https://github.com/oven-sh/bun",
          snippet: "Repository",
          position: 3,
        },
      ],
    });
  });

  test("requires configuration and validates before fetching", async () => {
    let fetched = false;
    const unconfigured = new TavilyProvider(defaultTavilyConfig, async () => {
      fetched = true;
      return Response.json({ results: [] });
    });

    await expect(unconfigured.search({ query: "hello" })).rejects.toThrow(
      "Tavily API key is not configured",
    );
    expect(fetched).toBe(false);

    const configured = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey: "secret" },
      async () => {
        fetched = true;
        return Response.json({ results: [] });
      },
    );

    await expect(configured.search({ query: "" })).rejects.toBeInstanceOf(
      TypeError,
    );
  });

  test("reports rate and usage limits without response bodies", async () => {
    const rateLimited = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey: "secret" },
      async () =>
        new Response("private body", {
          status: 429,
          headers: { "retry-after": "12" },
        }),
    );

    await expect(rateLimited.search({ query: "hello" })).rejects.toThrow(
      "Tavily search rate limited; retry after 12 seconds",
    );

    const usageLimited = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey: "secret" },
      async () => new Response("private body", { status: 432 }),
    );

    await expect(usageLimited.search({ query: "hello" })).rejects.toThrow(
      "Tavily search usage limit was reached",
    );
  });

  test("redacts transport errors and rejects malformed responses", async () => {
    const apiKey = "private-tavily-key";
    const failing = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey },
      async () => {
        throw new Error(apiKey);
      },
    );

    try {
      await failing.search({ query: "hello" });
      throw new Error("expected search to fail");
    } catch (error) {
      expect((error as Error).message).toBe("Tavily search request failed");
      expect((error as Error).message).not.toContain(apiKey);
    }

    const malformed = new TavilyProvider(
      { ...defaultTavilyConfig, apiKey: "secret" },
      async () => Response.json({ results: null }),
    );

    await expect(malformed.search({ query: "hello" })).rejects.toThrow(
      "Tavily search returned an invalid response",
    );
  });
});
