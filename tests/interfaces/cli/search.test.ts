import { describe, expect, test } from "bun:test";

import {
  formatSearchJson,
  formatSearchResult,
  parseSearchCommand,
} from "@src/interfaces/cli/commands/search.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseSearchCommand", () => {
  test("parses common search options", () => {
    expect(
      parseSearchCommand([
        "latest Bun release",
        "--provider",
        "tavily",
        "--limit",
        "8",
        "--out",
        "storage/search/bun.json",
        "--force",
        "--fresh",
        "--json",
      ]),
    ).toEqual({
      query: "latest Bun release",
      provider: "tavily",
      maxResults: 8,
      searchType: undefined,
      category: undefined,
      country: undefined,
      outputPath: "storage/search/bun.json",
      overwrite: true,
      fresh: true,
      json: true,
    });
  });

  test("defaults optional values", () => {
    expect(parseSearchCommand(["hello"])).toEqual({
      query: "hello",
      provider: undefined,
      maxResults: undefined,
      searchType: undefined,
      category: undefined,
      country: undefined,
      outputPath: undefined,
      overwrite: false,
      fresh: false,
      json: false,
    });
  });

  test("parses Exa search controls", () => {
    expect(
      parseSearchCommand([
        "latest research",
        "--provider",
        "exa",
        "--type",
        "instant",
        "--category",
        "research-paper",
        "--country",
        "ID",
        "--json",
      ]),
    ).toEqual({
      query: "latest research",
      provider: "exa",
      maxResults: undefined,
      searchType: "instant",
      category: "research-paper",
      country: "id",
      outputPath: undefined,
      overwrite: false,
      fresh: false,
      json: true,
    });
  });

  test("rejects invalid provider, limit, and provider-specific usage", () => {
    expect(() => parseSearchCommand(["hello", "--provider", "other"])).toThrow(
      CliUsageError,
    );
    expect(() => parseSearchCommand(["hello", "--limit", "0"])).toThrow(
      CliUsageError,
    );
    expect(() => parseSearchCommand(["hello", "--force"])).toThrow(
      CliUsageError,
    );
    expect(() =>
      parseSearchCommand(["hello", "--json", "--out", "results.json"]),
    ).not.toThrow();
    expect(() =>
      parseSearchCommand(["hello", "--provider", "serper", "--type", "fast"]),
    ).toThrow("require --provider exa");
    expect(() =>
      parseSearchCommand(["hello", "--provider", "exa", "--type", "deep"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseSearchCommand(["hello", "--provider", "exa", "--country", "indo"]),
    ).toThrow(CliUsageError);
  });
});

describe("formatSearchJson", () => {
  test("formats normalized JSON with provider-specific fields", () => {
    expect(
      formatSearchJson({
        provider: "tavily",
        query: "hello",
        results: [
          {
            title: "Example",
            url: "https://example.com/",
            snippet: "Result snippet",
            position: 1,
            score: 0.9,
          },
        ],
      }),
    ).toBe(
      `${JSON.stringify(
        {
          provider: "tavily",
          query: "hello",
          results: [
            {
              title: "Example",
              url: "https://example.com/",
              snippet: "Result snippet",
              position: 1,
              score: 0.9,
            },
          ],
        },
        null,
        2,
      )}\n`,
    );
  });
});

describe("formatSearchResult", () => {
  test("formats normalized terminal results", () => {
    expect(
      formatSearchResult({
        provider: "tavily",
        query: "hello",
        results: [
          {
            title: "Example",
            url: "https://example.com/\u001b\u009b",
            snippet: "Result snippet",
            position: 1,
            score: 0.9,
            publishedText: "today",
          },
        ],
      }),
    ).toBe(
      [
        "search results (tavily)",
        "",
        "1. Example",
        "   https://example.com/",
        "   Result snippet",
        "   score 0.9 | today",
        "",
      ].join("\n"),
    );
  });
});
