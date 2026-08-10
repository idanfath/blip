import { createBlip } from "@src/bootstrap.ts";
import {
  fetchProviders,
  serializeCrawlResult,
  serializeFetchResult,
  serializeMapResult,
  type CrawlRequest,
  type FetchOutputFormat,
  type FetchProvider,
  type FetchRequest,
  type MapRequest,
} from "@src/services/fetch/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedFetchCommand = FetchRequest & { json: boolean };
export type ParsedCrawlCommand = CrawlRequest & { json: boolean };
export type ParsedMapCommand = MapRequest & { json: boolean };

export async function runFetch(args: readonly string[]): Promise<number> {
  const { json, ...request } = parseFetchCommand(args);
  const result = await createBlip().fetch.fetch(request);

  if (result.outputPath) {
    console.log("fetch result written");
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(
    serializeFetchResult(result, json ? "json" : "markdown"),
  );
  return 0;
}

export async function runCrawl(args: readonly string[]): Promise<number> {
  const { json, ...request } = parseCrawlCommand(args);
  const result = await createBlip().fetch.crawl(request);

  if (result.outputPath) {
    console.log("crawl result written");
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(
    serializeCrawlResult(result, json ? "json" : "markdown"),
  );
  return 0;
}

export async function runMap(args: readonly string[]): Promise<number> {
  const { json, ...request } = parseMapCommand(args);
  const result = await createBlip().fetch.map(request);

  if (result.outputPath) {
    console.log("map result written");
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(serializeMapResult(result, json ? "json" : "markdown"));
  return 0;
}

export function parseFetchCommand(args: readonly string[]): ParsedFetchCommand {
  const url = readUrlArgument(args, "fetch");
  let provider: FetchProvider | undefined;
  let fresh = false;
  let maxCharacters: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--max-characters") {
      maxCharacters = readMaxCharacters(readOptionValue(args, ++index, option));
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

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  validateOutputOptions(outputPath, overwrite);

  return {
    url,
    provider,
    fresh,
    maxCharacters,
    outputPath,
    outputFormat: readOutputFormat(json),
    overwrite,
    json,
  };
}

export function parseCrawlCommand(args: readonly string[]): ParsedCrawlCommand {
  const url = readUrlArgument(args, "crawl");
  let provider: FetchProvider | undefined;
  let fresh = false;
  let limit: number | undefined;
  let targets: string[] | undefined;
  let maxCharacters: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--limit") {
      limit = readLimit(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--target") {
      targets = [
        ...(targets ?? []),
        ...readTargets(readOptionValue(args, ++index, option)),
      ];
      continue;
    }

    if (option === "--max-characters") {
      maxCharacters = readMaxCharacters(readOptionValue(args, ++index, option));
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

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  validateOutputOptions(outputPath, overwrite);

  if (provider === "tavily" && targets !== undefined) {
    throw new CliUsageError("--target requires --provider exa");
  }

  return {
    url,
    provider,
    fresh,
    limit,
    targets: targets ? [...new Set(targets)] : undefined,
    maxCharacters,
    outputPath,
    outputFormat: readOutputFormat(json),
    overwrite,
    json,
  };
}

export function parseMapCommand(args: readonly string[]): ParsedMapCommand {
  const url = readUrlArgument(args, "map");
  let provider: FetchProvider | undefined;
  let fresh = false;
  let limit: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--limit") {
      limit = readLimit(readOptionValue(args, ++index, option));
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

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  validateOutputOptions(outputPath, overwrite);

  if (provider === "exa") {
    throw new CliUsageError("map requires --provider tavily");
  }

  return {
    url,
    provider,
    fresh,
    limit,
    outputPath,
    outputFormat: readOutputFormat(json),
    overwrite,
    json,
  };
}

function readUrlArgument(args: readonly string[], command: string): string {
  const url = args[0];

  if (!url || url.startsWith("--")) {
    throw new CliUsageError(`${command} URL is required`);
  }

  return url;
}

function readProvider(value: string): FetchProvider {
  if (!(fetchProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown fetch provider: ${value}`);
  }

  return value as FetchProvider;
}

function readLimit(value: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new CliUsageError("--limit must be an integer from 1 to 100");
  }

  return parsed;
}

function readMaxCharacters(value: string): number {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new CliUsageError("--max-characters must be a positive integer");
  }

  return parsed;
}

function readTargets(value: string): string[] {
  const targets = value
    .split(",")
    .map((target) => target.trim())
    .filter(Boolean);

  if (targets.length === 0) {
    throw new CliUsageError("--target must contain at least one term");
  }

  return targets;
}

function readOutputFormat(json: boolean): FetchOutputFormat {
  return json ? "json" : "markdown";
}

function validateOutputOptions(
  outputPath: string | undefined,
  overwrite: boolean,
): void {
  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }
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
