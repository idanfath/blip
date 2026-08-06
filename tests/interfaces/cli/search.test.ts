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
      ]),
    ).toEqual({
      query: "latest Bun release",
      provider: "tavily",
      maxResults: 8,
      outputPath: "storage/search/bun.json",
      overwrite: true,
      json: false,
    });
  });

  test("defaults optional values", () => {
    expect(parseSearchCommand(["hello"])).toEqual({
      query: "hello",
      provider: undefined,
      maxResults: undefined,
      outputPath: undefined,
      overwrite: false,
      json: false,
    });
  });

  test("rejects invalid provider, limit, and force usage", () => {
    expect(() =>
      parseSearchCommand(["hello", "--provider", "other"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseSearchCommand(["hello", "--limit", "0"]),
    ).toThrow(CliUsageError);
    expect(() => parseSearchCommand(["hello", "--force"])).toThrow(
      CliUsageError,
    );
    expect(() =>
      parseSearchCommand(["hello", "--json", "--out", "results.json"]),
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
            url: "https://example.com/",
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
