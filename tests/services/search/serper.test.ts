import { describe, expect, test } from "bun:test";

import {
  defaultSerperConfig,
  SerperProvider,
} from "@src/services/search/index.ts";

describe("SerperProvider", () => {
  test("posts a basic search and normalizes organic results", async () => {
    let invocation:
      | {
          input: string;
          method?: string;
          apiKey?: string;
          contentType?: string;
          body?: string;
        }
      | undefined;
    const provider = new SerperProvider(
      { ...defaultSerperConfig, apiKey: "serper-secret" },
      async (input, init) => {
        const headers = new Headers(init?.headers);
        invocation = {
          input: input.toString(),
          method: init?.method,
          apiKey: headers.get("x-api-key") ?? undefined,
          contentType: headers.get("content-type") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          organic: [
            {
              title: " Example ",
              link: "https://example.com/article",
              snippet: " Result snippet ",
              date: "3 days ago",
              position: 2,
            },
            {
              title: "unsafe",
              link: "file:///private/data",
              position: 3,
            },
            {
              title: "Second",
              link: "https://second.example/path",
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
      input: "https://google.serper.dev/search",
      method: "POST",
      apiKey: "serper-secret",
      contentType: "application/json",
      body: JSON.stringify({ q: "latest Bun release", num: 2 }),
    });
    expect(result).toEqual({
      provider: "serper",
      query: "latest Bun release",
      results: [
        {
          title: "Example",
          url: "https://example.com/article",
          snippet: "Result snippet",
          publishedText: "3 days ago",
          position: 2,
        },
        {
          title: "Second",
          url: "https://second.example/path",
          position: 3,
        },
      ],
    });
  });

  test("rejects invalid input before fetching", async () => {
    let fetched = false;
    const provider = new SerperProvider(
      { ...defaultSerperConfig, apiKey: "secret" },
      async () => {
        fetched = true;
        return Response.json({});
      },
    );

    await expect(provider.search({ query: "   " })).rejects.toBeInstanceOf(
      TypeError,
    );
    await expect(
      provider.search({ query: "hello", maxResults: 21 }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(fetched).toBe(false);
  });

  test("requires configuration and redacts transport failures", async () => {
    const unconfigured = new SerperProvider(defaultSerperConfig, async () => {
      throw new Error("should not fetch");
    });

    await expect(unconfigured.search({ query: "hello" })).rejects.toThrow(
      "Serper API key is not configured",
    );

    const apiKey = "private-serper-key";
    const provider = new SerperProvider(
      { ...defaultSerperConfig, apiKey },
      async () => {
        throw new Error(apiKey);
      },
    );

    try {
      await provider.search({ query: "hello" });
      throw new Error("expected search to fail");
    } catch (error) {
      expect((error as Error).message).toBe("Serper search request failed");
      expect((error as Error).message).not.toContain(apiKey);
    }
  });

  test("reports status and malformed successful responses safely", async () => {
    const statusProvider = new SerperProvider(
      { ...defaultSerperConfig, apiKey: "secret" },
      async () => new Response("private body", { status: 429 }),
    );

    await expect(statusProvider.search({ query: "hello" })).rejects.toThrow(
      "Serper search failed with status 429",
    );

    const malformedProvider = new SerperProvider(
      { ...defaultSerperConfig, apiKey: "secret" },
      async () => Response.json({ organic: "not-an-array" }),
    );

    await expect(malformedProvider.search({ query: "hello" })).rejects.toThrow(
      "Serper search returned an invalid response",
    );
  });
});
