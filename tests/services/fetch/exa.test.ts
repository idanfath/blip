import { describe, expect, test } from "bun:test";

import {
  defaultExaFetchConfig,
  ExaFetchProvider,
} from "@src/services/fetch/index.ts";

describe("ExaFetchProvider", () => {
  test("fetches one URL as normalized Markdown content", async () => {
    let invocation:
      | {
          input: string;
          apiKey?: string;
          body?: string;
        }
      | undefined;
    const provider = new ExaFetchProvider(
      { ...defaultExaFetchConfig, apiKey: "exa-secret" },
      async (input, init) => {
        invocation = {
          input: input.toString(),
          apiKey: new Headers(init?.headers).get("x-api-key") ?? undefined,
          body: init?.body?.toString(),
        };
        return Response.json({
          results: [
            {
              url: "https://example.com/article",
              title: " Example article ",
              text: "# Hello\n\nWorld\n",
            },
          ],
          statuses: [
            {
              id: "https://example.com/article",
              status: "success",
            },
          ],
        });
      },
    );

    const result = await provider.fetch({
      url: " https://example.com/article ",
    });

    expect(invocation).toEqual({
      input: "https://api.exa.ai/contents",
      apiKey: "exa-secret",
      body: JSON.stringify({
        urls: ["https://example.com/article"],
        text: { verbosity: "full" },
        maxAgeHours: 0,
      }),
    });
    expect(result).toEqual({
      provider: "exa",
      url: "https://example.com/article",
      title: "Example article",
      content: "# Hello\n\nWorld",
    });
  });

  test("crawls a root URL and normalizes discovered subpages", async () => {
    let body: string | undefined;
    const provider = new ExaFetchProvider(
      { ...defaultExaFetchConfig, apiKey: "exa-secret" },
      async (_input, init) => {
        body = init?.body?.toString();
        return Response.json({
          results: [
            {
              url: "https://docs.example.com/",
              title: "Docs",
              text: "Root content",
              subpages: [
                {
                  url: "https://docs.example.com/api",
                  title: "API",
                  text: "API content",
                },
                {
                  url: "https://docs.example.com/guides",
                  title: "Guides",
                  text: "Guide content",
                },
              ],
            },
          ],
          statuses: [
            {
              id: "https://docs.example.com/",
              status: "success",
            },
          ],
        });
      },
    );

    const result = await provider.crawl({
      url: "https://docs.example.com",
      limit: 10,
      targets: [" api ", "guides", "api"],
    });

    expect(body).toBe(
      JSON.stringify({
        urls: ["https://docs.example.com/"],
        text: { verbosity: "full" },
        maxAgeHours: 0,
        subpages: 10,
        subpageTarget: ["api", "guides"],
      }),
    );
    expect(result).toEqual({
      provider: "exa",
      root: {
        url: "https://docs.example.com/",
        title: "Docs",
        content: "Root content",
      },
      pages: [
        {
          url: "https://docs.example.com/api",
          title: "API",
          content: "API content",
        },
        {
          url: "https://docs.example.com/guides",
          title: "Guides",
          content: "Guide content",
        },
      ],
    });
  });

  test("validates requests and maps Exa failures without leaking secrets", async () => {
    let fetched = false;
    const provider = new ExaFetchProvider(
      { ...defaultExaFetchConfig, apiKey: "private-key" },
      async () => {
        fetched = true;
        return Response.json({ results: [] });
      },
    );

    await expect(
      provider.fetch({ url: "file:///tmp/private" }),
    ).rejects.toThrow(
      "fetch URL must be an HTTP or HTTPS URL without credentials",
    );
    await expect(
      provider.crawl({ url: "https://example.com", limit: 0 }),
    ).rejects.toThrow("crawl limit must be an integer from 1 to 100");
    expect(fetched).toBe(false);

    const statusFailure = new ExaFetchProvider(
      { ...defaultExaFetchConfig, apiKey: "private-key" },
      async () =>
        Response.json({
          results: [],
          statuses: [
            {
              id: "https://example.com/",
              status: "error",
              error: {
                tag: "CRAWL_NOT_FOUND",
                httpStatusCode: 404,
                secret: "private-key",
              },
            },
          ],
        }),
    );

    await expect(
      statusFailure.fetch({ url: "https://example.com" }),
    ).rejects.toThrow("Exa fetch failed: CRAWL_NOT_FOUND / 404");

    const transportFailure = new ExaFetchProvider(
      { ...defaultExaFetchConfig, apiKey: "private-key" },
      async () => {
        throw new Error("private-key");
      },
    );
    await expect(
      transportFailure.fetch({ url: "https://example.com" }),
    ).rejects.toThrow("Exa fetch request failed");

    const unconfigured = new ExaFetchProvider(defaultExaFetchConfig);
    await expect(
      unconfigured.fetch({ url: "https://example.com" }),
    ).rejects.toThrow("Exa API key is not configured");
  });
});
