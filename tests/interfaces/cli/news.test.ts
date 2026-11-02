import { describe, expect, test } from "bun:test";

import {
  formatNewsJson,
  formatNewsResult,
  parseNewsCommand,
} from "@src/interfaces/cli/commands/news.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseNewsCommand", () => {
  test("parses news search options", () => {
    expect(
      parseNewsCommand([
        "search",
        "AI regulation",
        "--provider",
        "gnews",
        "--limit",
        "8",
        "--language",
        "EN",
        "--country",
        "US",
        "--fresh",
        "--from",
        "2026-08-01",
        "--to",
        "2026-08-03T12:00:00Z",
        "--in",
        "title,description,title",
        "--sort",
        "relevance",
        "--out",
        "storage/news/ai.json",
        "--force",
      ]),
    ).toEqual({
      operation: "search",
      request: {
        query: "AI regulation",
        provider: "gnews",
        maxResults: 8,
        language: "en",
        country: "us",
        fresh: true,
        from: "2026-08-01",
        to: "2026-08-03T12:00:00Z",
        searchFields: ["title", "description"],
        sortBy: "relevance",
        outputPath: "storage/news/ai.json",
        overwrite: true,
      },
      json: false,
    });
  });

  test("parses headline category and query", () => {
    expect(
      parseNewsCommand([
        "headlines",
        "--category",
        "technology",
        "--query",
        "AI",
        "--country",
        "id",
      ]),
    ).toEqual({
      operation: "headlines",
      request: {
        category: "technology",
        query: "AI",
        country: "id",
        overwrite: false,
      },
      json: false,
    });
  });

  test("accepts the additional news providers", () => {
    expect(
      parseNewsCommand(["search", "AI regulation", "--provider", "currents"]),
    ).toMatchObject({
      operation: "search",
      request: { provider: "currents" },
      json: false,
    });
    expect(
      parseNewsCommand(["headlines", "--provider", "newsdata", "--json"]),
    ).toMatchObject({
      operation: "headlines",
      request: { provider: "newsdata" },
      json: true,
    });
  });

  test("rejects invalid operations and options", () => {
    expect(() => parseNewsCommand([])).toThrow(CliUsageError);
    expect(() => parseNewsCommand(["other"])).toThrow(CliUsageError);
    expect(() =>
      parseNewsCommand(["search", "hello", "--provider", "other"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseNewsCommand(["headlines", "--category", "weather"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseNewsCommand(["search", "hello", "--in", "title,unknown"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseNewsCommand(["headlines", "--from", "2026-08-01"]),
    ).toThrow(CliUsageError);
    expect(() => parseNewsCommand(["headlines", "--force"])).toThrow(
      CliUsageError,
    );
    expect(() =>
      parseNewsCommand(["search", "hello", "--json", "--out", "news.json"]),
    ).not.toThrow();
  });
});

describe("formatNewsResult", () => {
  test("formats normalized headline results", () => {
    expect(
      formatNewsResult({
        operation: "headlines",
        provider: "gnews",
        category: "technology",
        totalCount: 12,
        articles: [
          {
            title: "Example headline",
            url: "https://example.com/article",
            description: "Article summary",
            publishedAt: "2026-08-03T10:00:00Z",
            source: { name: "Example News" },
            position: 1,
          },
        ],
      }),
    ).toBe(
      [
        "news headlines (gnews)",
        "category: technology",
        "total available: 12",
        "",
        "1. Example headline",
        "   Example News | 2026-08-03T10:00:00Z",
        "   https://example.com/article",
        "   Article summary",
        "",
      ].join("\n"),
    );
  });
});

describe("formatNewsJson", () => {
  test("formats normalized JSON", () => {
    const result = {
      operation: "headlines" as const,
      provider: "gnews" as const,
      category: "technology" as const,
      totalCount: 12,
      articles: [],
    };
    expect(formatNewsJson(result)).toBe(`${JSON.stringify(result, null, 2)}\n`);
  });
});
