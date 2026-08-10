import { createBlip } from "@src/bootstrap.ts";
import {
  exaSearchCategories,
  exaSearchTypes,
  searchProviders,
  type ExaSearchCategory,
  type ExaSearchType,
  type SearchProvider,
  type SearchRequest,
  type SearchResult,
} from "@src/services/search/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedSearchCommand = SearchRequest & { json: boolean };

export async function runSearch(args: readonly string[]): Promise<number> {
  const { json, ...request } = parseSearchCommand(args);
  const result = await createBlip().search.search(request);

  if (result.outputPath) {
    console.log("search results written");
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(
    json ? formatSearchJson(result) : formatSearchResult(result),
  );
  return 0;
}

export function parseSearchCommand(
  args: readonly string[],
): ParsedSearchCommand {
  const query = args[0];

  if (!query) {
    throw new CliUsageError("search query is required");
  }

  let provider: SearchProvider | undefined;
  let maxResults: number | undefined;
  let searchType: ExaSearchType | undefined;
  let category: ExaSearchCategory | undefined;
  let country: string | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let fresh = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--limit") {
      maxResults = readResultLimit(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--type") {
      searchType = readExaSearchType(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--category") {
      category = readExaSearchCategory(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--country") {
      country = readCountry(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  if (json && outputPath !== undefined) {
    throw new CliUsageError("--json cannot be combined with --out");
  }

  if (
    provider !== "exa" &&
    (searchType !== undefined ||
      category !== undefined ||
      country !== undefined)
  ) {
    throw new CliUsageError(
      "--type, --category, and --country require --provider exa",
    );
  }

  return {
    query,
    provider,
    maxResults,
    searchType,
    category,
    country,
    outputPath,
    overwrite,
    fresh,
    json,
  };
}

export function formatSearchJson(result: SearchResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

export function formatSearchResult(result: SearchResult): string {
  const lines = [`search results (${result.provider})`];

  if (result.results.length === 0) {
    lines.push("", "no results");
    return `${lines.join("\n")}\n`;
  }

  for (const item of result.results) {
    lines.push(
      "",
      `${item.position}. ${sanitizeTerminalText(item.title)}`,
      `   ${item.url}`,
    );

    if (item.snippet) {
      lines.push(`   ${sanitizeTerminalText(item.snippet)}`);
    }

    const details: string[] = [];

    if (item.score !== undefined) {
      details.push(`score ${item.score}`);
    }

    if (item.publishedText) {
      details.push(sanitizeTerminalText(item.publishedText));
    }

    if (details.length > 0) {
      lines.push(`   ${details.join(" | ")}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

function sanitizeTerminalText(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function readProvider(value: string): SearchProvider {
  if (!(searchProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown search provider: ${value}`);
  }

  return value as SearchProvider;
}

function readExaSearchType(value: string): ExaSearchType {
  if (!(exaSearchTypes as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown Exa search type: ${value}`);
  }

  return value as ExaSearchType;
}

function readExaSearchCategory(value: string): ExaSearchCategory {
  if (!(exaSearchCategories as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown Exa search category: ${value}`);
  }

  return value as ExaSearchCategory;
}

function readCountry(value: string): string {
  const normalized = value.trim().toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new CliUsageError("--country must be a two-letter code");
  }

  return normalized;
}

function readResultLimit(value: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    throw new CliUsageError("--limit must be an integer from 1 to 20");
  }

  return parsed;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
