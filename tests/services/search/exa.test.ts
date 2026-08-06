import { describe, expect, test } from "bun:test";

import {
  defaultExaConfig,
  ExaProvider,
} from "@src/services/search/index.ts";

describe("ExaProvider", () => {
  test("posts search controls and normalizes highlighted results", async () => {
    let invocation:
      | {
          input: string;
          apiKey?: string;
          body?: string;
        }
      | undefined;
    const provider = new ExaProvider(
      { ...defaultExaConfig, apiKey: "exa-secret" },
      async (input, init) => {
        invocation = {
          input: input.toString(),
          apiKey: new Headers(init?.headers).get("x-api-key") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          results: [
            {
              title: " Bun release ",
              url: "https://bun.sh/blog/release",
              publishedDate: "2026-08-01T00:00:00.000Z",
              highlights: [" First excerpt ", "Second excerpt"],
              highlightScores: [0.9, 0.8],
            },
            {
              title: "unsafe",
              url: "javascript:alert(1)",
              highlights: ["skip"],
            },
          ],
        });
      },
    );

    const result = await provider.search({
      query: " latest Bun release ",
      maxResults: 2,
      searchType: "fast",
      category: "research-paper",
      country: "id",
    });

    expect(invocation).toEqual({
      input: "https://api.exa.ai/search",
      apiKey: "exa-secret",
      body: JSON.stringify({
        query: "latest Bun release",
        type: "fast",
        numResults: 2,
        category: "research paper",
        userLocation: "ID",
        contents: { highlights: true },
      }),
    });
    expect(result).toEqual({
      provider: "exa",
      query: "latest Bun release",
      results: [
        {
          title: "Bun release",
          url: "https://bun.sh/blog/release",
          snippet: "First excerpt\n\nSecond excerpt",
          position: 1,
          publishedText: "2026-08-01T00:00:00.000Z",
        },
      ],
    });
  });

  test("validates before fetching", async () => {
    let fetched = false;
    const provider = new ExaProvider(
      { ...defaultExaConfig, apiKey: "secret" },
      async () => {
        fetched = true;
        return Response.json({ results: [] });
      },
    );

    await expect(provider.search({ query: "", country: "id" })).rejects.toBeInstanceOf(
      TypeError,
    );
    await expect(provider.search({ query: "hello", country: "ind" })).rejects.toThrow(
      "Exa search country must be a two-letter code",
    );
    expect(fetched).toBe(false);
  });

  test("requires configuration and maps failures safely", async () => {
    const unconfigured = new ExaProvider(defaultExaConfig);
    await expect(unconfigured.search({ query: "hello" })).rejects.toThrow(
      "Exa API key is not configured",
    );

    const failing = new ExaProvider(
      { ...defaultExaConfig, apiKey: "private-key" },
      async () => {
        throw new Error("private-key");
      },
    );
    await expect(failing.search({ query: "hello" })).rejects.toThrow(
      "Exa search request failed",
    );

    const malformed = new ExaProvider(
      { ...defaultExaConfig, apiKey: "secret" },
      async () => Response.json({ results: null }),
    );
    await expect(malformed.search({ query: "hello" })).rejects.toThrow(
      "Exa search returned an invalid response",
    );
  });
});
