import { createBlip } from "@src/bootstrap.ts";
import {
  newsCategories,
  newsProviders,
  newsSearchFields,
  newsSortValues,
  type NewsCategory,
  type NewsHeadlinesRequest,
  type NewsProvider,
  type NewsResult,
  type NewsSearchRequest,
  type NewsSearchField,
  type NewsSortBy,
} from "@src/services/news/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedNewsCommand =
  | { operation: "search"; request: NewsSearchRequest; json: boolean }
  | { operation: "headlines"; request: NewsHeadlinesRequest; json: boolean };

export async function runNews(args: readonly string[]): Promise<number> {
  const command = parseNewsCommand(args);
  const news = createBlip().news;
  const result =
    command.operation === "search"
      ? await news.search(command.request)
      : await news.headlines(command.request);

  if (result.outputPath) {
    console.log(`news ${result.operation} results written`);
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(
    command.json ? formatNewsJson(result) : formatNewsResult(result),
  );
  return 0;
}

export function parseNewsCommand(args: readonly string[]): ParsedNewsCommand {
  const operation = args[0];

  if (operation === "search") {
    const parsed = parseNewsSearch(args.slice(1));
    return { operation, request: parsed.request, json: parsed.json };
  }

  if (operation === "headlines") {
    const parsed = parseNewsHeadlines(args.slice(1));
    return { operation, request: parsed.request, json: parsed.json };
  }

  if (!operation) {
    throw new CliUsageError("news operation is required: search or headlines");
  }

  throw new CliUsageError(`unknown news operation: ${operation}`);
}

export function formatNewsResult(result: NewsResult): string {
  const lines = [
    result.operation === "search"
      ? `news search results (${result.provider})`
      : `news headlines (${result.provider})`,
  ];

  if (result.operation === "search") {
    lines.push(`query: ${sanitizeTerminalText(result.query)}`);
  } else {
    lines.push(`category: ${result.category}`);

    if (result.query) {
      lines.push(`query: ${sanitizeTerminalText(result.query)}`);
    }
  }

  if (result.totalCount !== undefined) {
    lines.push(`total available: ${result.totalCount}`);
  }

  if (result.articles.length === 0) {
    lines.push("", "no articles");
    return `${lines.join("\n")}\n`;
  }

  for (const article of result.articles) {
    lines.push(
      "",
      `${article.position}. ${sanitizeTerminalText(article.title)}`,
    );

    const details = [sanitizeTerminalText(article.source.name)];

    if (article.publishedAt) {
      details.push(sanitizeTerminalText(article.publishedAt));
    }

    lines.push(`   ${details.join(" | ")}`, `   ${article.url}`);

    if (article.description) {
      lines.push(`   ${sanitizeTerminalText(article.description)}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function formatNewsJson(result: NewsResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

function parseNewsSearch(args: readonly string[]): {
  request: NewsSearchRequest;
  json: boolean;
} {
  const query = args[0];

  if (!query) {
    throw new CliUsageError("news search query is required");
  }

  const request: NewsSearchRequest = {
    query,
    overwrite: false,
  };
  const state = { json: false };

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--from") {
      request.from = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--to") {
      request.to = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--in") {
      request.searchFields = readSearchFields(
        readOptionValue(args, ++index, option),
      );
      continue;
    }

    if (option === "--sort") {
      request.sortBy = readSortBy(readOptionValue(args, ++index, option));
      continue;
    }

    index = parseCommonOption(args, index, request, state);
  }

  validateForce(request);
  return { request, json: state.json };
}

function parseNewsHeadlines(args: readonly string[]): {
  request: NewsHeadlinesRequest;
  json: boolean;
} {
  const request: NewsHeadlinesRequest = { overwrite: false };
  const state = { json: false };

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--from" || option === "--to" || option === "--in") {
      throw new CliUsageError(`news headlines do not support ${option}`);
    }

    if (option === "--category") {
      request.category = readCategory(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--query") {
      request.query = readOptionValue(args, ++index, option);
      continue;
    }

    index = parseCommonOption(args, index, request, state);
  }

  validateForce(request);
  return { request, json: state.json };
}

function parseCommonOption(
  args: readonly string[],
  index: number,
  request: NewsSearchRequest | NewsHeadlinesRequest,
  state: { json: boolean },
): number {
  const option = args[index];

  if (option === "--provider") {
    request.provider = readProvider(readOptionValue(args, ++index, option));
    return index;
  }

  if (option === "--limit") {
    request.maxResults = readResultLimit(
      readOptionValue(args, ++index, option),
    );
    return index;
  }

  if (option === "--language") {
    request.language = readCode(readOptionValue(args, ++index, option), option);
    return index;
  }

  if (option === "--country") {
    request.country = readCode(readOptionValue(args, ++index, option), option);
    return index;
  }

  if (option === "--fresh") {
    request.fresh = true;
    return index;
  }

  if (option === "--out") {
    request.outputPath = readOptionValue(args, ++index, option);
    return index;
  }

  if (option === "--force") {
    request.overwrite = true;
    return index;
  }

  if (option === "--json") {
    state.json = true;
    return index;
  }

  throw new CliUsageError(`unknown option: ${option}`);
}

function validateForce(
  request: NewsSearchRequest | NewsHeadlinesRequest,
): void {
  if (request.overwrite && request.outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }
}

function readProvider(value: string): NewsProvider {
  if (!(newsProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown news provider: ${value}`);
  }

  return value as NewsProvider;
}

function readResultLimit(value: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new CliUsageError("--limit must be an integer from 1 to 100");
  }

  return parsed;
}

function readCode(value: string, option: string): string {
  const normalized = value.trim().toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new CliUsageError(`${option} must be a two-letter code`);
  }

  return normalized;
}

function readSearchFields(value: string): NewsSearchField[] {
  const fields = value
    .split(",")
    .map((field) => field.trim().toLowerCase())
    .filter(Boolean);

  if (fields.length === 0) {
    throw new CliUsageError("--in requires at least one search field");
  }

  const normalized: NewsSearchField[] = [];

  for (const field of fields) {
    if (!(newsSearchFields as readonly string[]).includes(field)) {
      throw new CliUsageError(
        `--in fields must be one of: ${newsSearchFields.join(", ")}`,
      );
    }

    if (!normalized.includes(field as NewsSearchField)) {
      normalized.push(field as NewsSearchField);
    }
  }

  return normalized;
}

function readSortBy(value: string): NewsSortBy {
  if (!(newsSortValues as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--sort must be one of: ${newsSortValues.join(", ")}`,
    );
  }

  return value as NewsSortBy;
}

function readCategory(value: string): NewsCategory {
  if (!(newsCategories as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown news category: ${value}`);
  }

  return value as NewsCategory;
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

function sanitizeTerminalText(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
