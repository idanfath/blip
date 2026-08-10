import { describe, expect, test } from "bun:test";

import {
  defaultTavilyFetchConfig,
  TavilyFetchProvider,
} from "@src/services/fetch/index.ts";

describe("TavilyFetchProvider", () => {
  test("fetches one URL with advanced Markdown extraction", async () => {
    let invocation:
      | { input: string; authorization?: string; body?: string }
      | undefined;
    const provider = new TavilyFetchProvider(
      { ...defaultTavilyFetchConfig, apiKey: "tvly-secret" },
      async (input, init) => {
        invocation = {
          input: input.toString(),
          authorization:
            new Headers(init?.headers).get("authorization") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          results: [
            {
              url: "https://example.com/article",
              raw_content: "# Hello\n\nWorld\n",
            },
          ],
          failed_results: [],
        });
      },
    );

    const result = await provider.fetch({
      url: " https://example.com/article ",
    });

    expect(invocation).toEqual({
      input: "https://api.tavily.com/extract",
      authorization: "Bearer tvly-secret",
      body: JSON.stringify({
        urls: "https://example.com/article",
        extract_depth: "advanced",
        format: "markdown",
      }),
    });
    expect(result).toEqual({
      provider: "tavily",
      url: "https://example.com/article",
      content: "# Hello\n\nWorld",
    });
  });

  test("crawls one level, keeps root separate, and caps discovered pages", async () => {
    const bodies: string[] = [];
    const provider = new TavilyFetchProvider(
      { ...defaultTavilyFetchConfig, apiKey: "tvly-secret" },
      async (input, init) => {
        bodies.push(init?.body?.toString() ?? "");

        if (input.toString().endsWith("/extract")) {
          return Response.json({
            results: [
              {
                url: "https://docs.example.com/",
                raw_content: "Root",
              },
            ],
            failed_results: [],
          });
        }

        return Response.json({
          base_url: "docs.example.com",
          results: [
            {
              url: "https://docs.example.com/",
              raw_content: "Root duplicate",
            },
            {
              url: "https://docs.example.com/api",
              raw_content: "API",
            },
            {
              url: "https://docs.example.com/guides",
              raw_content: "Guides",
            },
          ],
        });
      },
    );

    const result = await provider.crawl({
      url: "https://docs.example.com",
      limit: 2,
    });

    expect(bodies[1]).toBe(
      JSON.stringify({
        url: "https://docs.example.com/",
        max_depth: 1,
        limit: 3,
        allow_external: false,
        extract_depth: "advanced",
        format: "markdown",
      }),
    );
    expect(result).toEqual({
      provider: "tavily",
      root: {
        url: "https://docs.example.com/",
        content: "Root",
      },
      pages: [
        { url: "https://docs.example.com/api", content: "API" },
        { url: "https://docs.example.com/guides", content: "Guides" },
      ],
    });
  });

  test("maps URLs and rejects unsupported crawl targets safely", async () => {
    let body = "";
    const provider = new TavilyFetchProvider(
      { ...defaultTavilyFetchConfig, apiKey: "tvly-secret" },
      async (_input, init) => {
        body = init?.body?.toString() ?? "";
        return Response.json({
          base_url: "docs.example.com",
          results: [
            "https://docs.example.com/",
            "https://docs.example.com/api",
            "javascript:alert(1)",
            "https://docs.example.com/guides",
          ],
        });
      },
    );

    const result = await provider.map({
      url: "https://docs.example.com",
      limit: 10,
    });

    expect(body).toBe(
      JSON.stringify({
        url: "https://docs.example.com/",
        max_depth: 1,
        limit: 11,
        allow_external: false,
      }),
    );
    expect(result.urls).toEqual([
      "https://docs.example.com/api",
      "https://docs.example.com/guides",
    ]);

    await expect(
      provider.crawl({
        url: "https://docs.example.com",
        limit: 10,
        targets: ["api"],
      }),
    ).rejects.toThrow("crawl targets require Exa");
  });

  test("requires configuration and maps usage failures", async () => {
    const unconfigured = new TavilyFetchProvider(defaultTavilyFetchConfig);
    await expect(
      unconfigured.fetch({ url: "https://example.com" }),
    ).rejects.toThrow("Tavily API key is not configured");

    const limited = new TavilyFetchProvider(
      { ...defaultTavilyFetchConfig, apiKey: "private-key" },
      async () => new Response("private-key", { status: 432 }),
    );
    await expect(limited.fetch({ url: "https://example.com" })).rejects.toThrow(
      "Tavily fetch usage limit was reached",
    );
  });
});
