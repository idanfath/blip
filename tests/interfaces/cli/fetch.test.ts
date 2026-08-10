import { describe, expect, test } from "bun:test";

import {
  parseCrawlCommand,
  parseFetchCommand,
  parseMapCommand,
} from "@src/interfaces/cli/commands/fetch.ts";

describe("fetch, crawl, and map commands", () => {
  test("parses fetch with JSON file output", () => {
    expect(
      parseFetchCommand([
        "https://example.com/article",
        "--provider",
        "exa",
        "--fresh",
        "--max-characters",
        "5000",
        "--json",
        "--out",
        "article.json",
        "--force",
      ]),
    ).toEqual({
      url: "https://example.com/article",
      provider: "exa",
      fresh: true,
      maxCharacters: 5000,
      outputPath: "article.json",
      outputFormat: "json",
      overwrite: true,
      json: true,
    });
  });

  test("parses crawl limits and repeated target terms", () => {
    expect(
      parseCrawlCommand([
        "https://docs.example.com",
        "--limit",
        "12",
        "--target",
        "api, guides",
        "--target",
        "reference,api",
        "--out",
        "docs.md",
      ]),
    ).toEqual({
      url: "https://docs.example.com",
      provider: undefined,
      fresh: false,
      limit: 12,
      targets: ["api", "guides", "reference"],
      maxCharacters: undefined,
      outputPath: "docs.md",
      outputFormat: "markdown",
      overwrite: false,
      json: false,
    });
  });

  test("parses Tavily map and provider-specific crawl constraints", () => {
    expect(
      parseMapCommand([
        "https://docs.example.com",
        "--provider",
        "tavily",
        "--fresh",
        "--limit",
        "20",
        "--json",
      ]),
    ).toEqual({
      url: "https://docs.example.com",
      provider: "tavily",
      fresh: true,
      limit: 20,
      outputPath: undefined,
      outputFormat: "json",
      overwrite: false,
      json: true,
    });

    expect(() =>
      parseCrawlCommand([
        "https://docs.example.com",
        "--provider",
        "tavily",
        "--target",
        "api",
      ]),
    ).toThrow("--target requires --provider exa");
    expect(() =>
      parseMapCommand(["https://docs.example.com", "--provider", "exa"]),
    ).toThrow("map requires --provider tavily");
  });

  test("keeps URL-only crawl valid and rejects invalid options", () => {
    expect(parseCrawlCommand(["https://docs.example.com"])).toEqual({
      url: "https://docs.example.com",
      provider: undefined,
      fresh: false,
      limit: undefined,
      targets: undefined,
      maxCharacters: undefined,
      outputPath: undefined,
      outputFormat: "markdown",
      overwrite: false,
      json: false,
    });

    expect(() => parseFetchCommand([])).toThrow("fetch URL is required");
    expect(() =>
      parseCrawlCommand(["https://example.com", "--limit", "0"]),
    ).toThrow("--limit must be an integer from 1 to 100");
    expect(() =>
      parseCrawlCommand(["https://example.com", "--target", ", ,"]),
    ).toThrow("--target must contain at least one term");
    expect(() => parseFetchCommand(["https://example.com", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() =>
      parseFetchCommand(["https://example.com", "--provider", "jina"]),
    ).toThrow("unknown fetch provider: jina");
  });
});
