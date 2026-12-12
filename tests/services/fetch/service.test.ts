import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  FetchService,
  selectFetchProvider,
  selectMapProvider,
} from "@src/services/fetch/index.ts";

const unusedTavily = {
  config: { apiKey: undefined, timeoutMs: 30_000 },
  async fetch() {
    throw new Error("unused");
  },
  async crawl() {
    throw new Error("unused");
  },
  async map() {
    throw new Error("unused");
  },
};

describe("FetchService", () => {
  test("ignores whitespace-only keys for fetch, crawl, and map", async () => {
    const blank = {
      ...unusedTavily,
      config: { apiKey: " \t ", timeoutMs: 30_000 },
    };
    const service = new FetchService(blank, blank);
    const url = "https://example.com/";

    await expect(service.fetch({ url })).rejects.toThrow(
      "no fetch providers are configured",
    );
    await expect(service.crawl({ url, provider: "exa" })).rejects.toThrow(
      "fetch provider is not configured: exa",
    );
    await expect(service.map({ url })).rejects.toThrow(
      "no map providers are configured",
    );
  });

  test("caches full fetch results before truncation and refreshes explicitly", async () => {
    const entries = new Map<string, unknown>();
    const ttls: number[] = [];
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown, ttlMs: number) {
        entries.set(`${namespace}:${key}`, value);
        ttls.push(ttlMs);
      },
    };
    let calls = 0;
    const provider = {
      config: { apiKey: "exa", timeoutMs: 30_000 },
      async fetch() {
        calls += 1;
        return {
          provider: "exa" as const,
          url: "https://example.com/",
          content: calls === 1 ? "123456789" : "abcdefghi",
        };
      },
      async crawl() {
        throw new Error("unused");
      },
    };
    const service = new FetchService(
      provider,
      unusedTavily,
      undefined,
      undefined,
      { cache, cacheTtlMs: 1234 },
    );

    expect(
      await service.fetch({
        url: "https://example.com",
        maxCharacters: 3,
      }),
    ).toMatchObject({ content: "123" });
    expect(
      await service.fetch({
        url: "https://example.com/",
        maxCharacters: 6,
      }),
    ).toMatchObject({ content: "123456" });
    expect(calls).toBe(1);

    expect(
      await service.fetch({
        url: "https://example.com",
        fresh: true,
        maxCharacters: 4,
      }),
    ).toMatchObject({ content: "abcd" });
    expect(
      await service.fetch({
        url: "https://example.com",
        maxCharacters: 9,
      }),
    ).toMatchObject({ content: "abcdefghi" });
    expect(calls).toBe(2);
    expect(ttls).toEqual([1234, 1234]);
  });

  test("caches crawl and map results with operation inputs in their keys", async () => {
    const entries = new Map<string, unknown>();
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown) {
        entries.set(`${namespace}:${key}`, value);
      },
    };
    let crawlCalls = 0;
    let mapCalls = 0;
    const tavily = {
      config: { apiKey: "tavily", timeoutMs: 30_000 },
      async fetch() {
        throw new Error("unused");
      },
      async crawl(request: { limit: number }) {
        crawlCalls += 1;
        return {
          provider: "tavily" as const,
          root: { url: "https://docs.example.com/", content: "Root" },
          pages: Array.from({ length: request.limit }, (_, index) => ({
            url: `https://docs.example.com/${index + 1}`,
            content: "Page",
          })),
        };
      },
      async map(request: { limit: number }) {
        mapCalls += 1;
        return {
          provider: "tavily" as const,
          rootUrl: "https://docs.example.com/",
          urls: Array.from(
            { length: request.limit },
            (_, index) => `https://docs.example.com/${index + 1}`,
          ),
        };
      },
    };
    const exa = {
      config: { apiKey: undefined, timeoutMs: 30_000 },
      async fetch() {
        throw new Error("unused");
      },
      async crawl() {
        throw new Error("unused");
      },
    };
    const service = new FetchService(exa, tavily, undefined, undefined, {
      cache,
    });

    await service.crawl({ url: "https://docs.example.com", limit: 1 });
    await service.crawl({ url: "https://docs.example.com/", limit: 1 });
    await service.crawl({ url: "https://docs.example.com", limit: 2 });
    await service.map({ url: "https://docs.example.com", limit: 1 });
    await service.map({ url: "https://docs.example.com/", limit: 1 });

    expect(crawlCalls).toBe(2);
    expect(mapCalls).toBe(1);
  });

  test("uses Exa, truncates content, and writes JSON explicitly", async () => {
    const writes: Array<{
      path: string;
      contents: string;
      overwrite?: boolean;
    }> = [];
    const provider = {
      config: { apiKey: "exa", timeoutMs: 30_000 },
      async fetch() {
        return {
          provider: "exa" as const,
          url: "https://example.com/",
          title: "Example",
          content: "123456789",
        };
      },
      async crawl() {
        throw new Error("unused");
      },
    };
    const service = new FetchService(
      provider,
      unusedTavily,
      undefined,
      async (path, contents, options) => {
        writes.push({
          path,
          contents: contents.toString(),
          overwrite: options?.overwrite,
        });
      },
    );

    const result = await service.fetch({
      url: "https://example.com",
      maxCharacters: 5,
      outputPath: "out/page.json",
      outputFormat: "json",
      overwrite: true,
    });

    expect(result).toEqual({
      provider: "exa",
      url: "https://example.com/",
      title: "Example",
      content: "12345",
      outputPath: resolve("out/page.json"),
    });
    expect(writes).toEqual([
      {
        path: resolve("out/page.json"),
        contents: `${JSON.stringify(
          {
            provider: "exa",
            url: "https://example.com/",
            title: "Example",
            content: "12345",
          },
          null,
          2,
        )}\n`,
        overwrite: true,
      },
    ]);
  });

  test("uses the default crawl limit and writes one combined Markdown file", async () => {
    let requestedLimit: number | undefined;
    let requestedTargets: string[] | undefined;
    let written = "";
    const provider = {
      config: { apiKey: "exa", timeoutMs: 30_000 },
      async fetch() {
        throw new Error("unused");
      },
      async crawl(request: { limit: number; targets?: string[] }) {
        requestedLimit = request.limit;
        requestedTargets = request.targets;
        return {
          provider: "exa" as const,
          root: {
            url: "https://docs.example.com/",
            title: "Docs",
            content: "Root",
          },
          pages: [
            {
              url: "https://docs.example.com/api",
              title: "API",
              content: "API body",
            },
          ],
        };
      },
    };
    const service = new FetchService(
      provider,
      unusedTavily,
      undefined,
      async (_path, contents) => {
        written = contents.toString();
      },
    );

    const result = await service.crawl({
      url: "https://docs.example.com",
      targets: ["api"],
      outputPath: "docs.md",
    });

    expect(requestedLimit).toBe(10);
    expect(requestedTargets).toEqual(["api"]);
    expect(result.pages).toHaveLength(1);
    expect(written).toBe(
      "# Docs\n\nSource: https://docs.example.com/\n\nRoot\n\n---\n\n" +
        "# API\n\nSource: https://docs.example.com/api\n\nAPI body\n",
    );
  });

  test("maps through Tavily as the sole map-capable provider", async () => {
    let requestedLimit: number | undefined;
    const tavily = {
      config: { apiKey: "tavily", timeoutMs: 30_000 },
      async fetch() {
        throw new Error("unused");
      },
      async crawl() {
        throw new Error("unused");
      },
      async map(request: { limit: number }) {
        requestedLimit = request.limit;
        return {
          provider: "tavily" as const,
          rootUrl: "https://docs.example.com/",
          urls: [
            "https://docs.example.com/api",
            "https://docs.example.com/guides",
          ],
        };
      },
    };
    const exa = {
      config: { apiKey: "exa", timeoutMs: 30_000 },
      async fetch() {
        throw new Error("unused");
      },
      async crawl() {
        throw new Error("unused");
      },
    };
    const service = new FetchService(exa, tavily, "exa");

    const result = await service.map({ url: "https://docs.example.com" });

    expect(requestedLimit).toBe(10);
    expect(result.urls).toHaveLength(2);
    expect(selectMapProvider(undefined, true)).toBe("tavily");
    expect(() => selectMapProvider("exa", true)).toThrow(
      "map is not supported by fetch provider: exa",
    );
  });

  test("rejects invalid output, unsupported targets, and ambiguous selection", async () => {
    let called = false;
    const exa = {
      config: { apiKey: "exa", timeoutMs: 30_000 },
      async fetch() {
        called = true;
        throw new Error("should not run");
      },
      async crawl() {
        called = true;
        throw new Error("should not run");
      },
    };
    const tavily = {
      config: { apiKey: "tavily", timeoutMs: 30_000 },
      async fetch() {
        called = true;
        throw new Error("should not run");
      },
      async crawl() {
        called = true;
        throw new Error("should not run");
      },
      async map() {
        called = true;
        throw new Error("should not run");
      },
    };
    const service = new FetchService(exa, tavily);

    await expect(
      service.fetch({
        url: "https://example.com",
        outputPath: "page.json",
      }),
    ).rejects.toThrow(
      "fetch Markdown output path must use the .md or .markdown extension",
    );
    await expect(
      service.crawl({
        url: "https://example.com",
        provider: "tavily",
        targets: ["api"],
      }),
    ).rejects.toThrow("crawl targets require Exa");
    expect(called).toBe(false);

    expect(() =>
      selectFetchProvider(undefined, undefined, false, false),
    ).toThrow("no fetch providers are configured");
    expect(() => selectFetchProvider("exa", undefined, false, true)).toThrow(
      "fetch provider is not configured: exa",
    );
    expect(() => selectFetchProvider(undefined, undefined, true, true)).toThrow(
      "multiple fetch providers are configured",
    );
    expect(selectFetchProvider(undefined, "tavily", true, true)).toBe("tavily");
  });
});
