import { createBlip } from "@src/bootstrap.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import {
  llamaParseTiers,
  parserProviders,
  type LlamaParseTier,
  type ParsedDocument,
  type ParserProvider,
} from "@src/services/parser/index.ts";
import { extname, resolve } from "node:path";

import { CliUsageError } from "../errors.ts";

export const parseOutputFormats = ["markdown", "text", "json"] as const;
export type ParseOutputFormat = (typeof parseOutputFormats)[number];

export type ParsedParseCommand = {
  inputPath: string;
  provider?: ParserProvider;
  format: ParseOutputFormat;
  pages?: string;
  tier?: LlamaParseTier;
  version?: string;
  prompt?: string;
  outputPath?: string;
  overwrite: boolean;
};

export async function runParse(args: readonly string[]): Promise<number> {
  const parsed = parseParseCommand(args);
  const result = await createBlip().parser.parse({
    inputPath: parsed.inputPath,
    provider: parsed.provider,
    pages: parsed.pages,
    tier: parsed.tier,
    version: parsed.version,
    prompt: parsed.prompt,
  });
  const output = formatParseResult(result, parsed.format);

  if (!parsed.outputPath) {
    process.stdout.write(output);
    return 0;
  }

  const outputPath = validateOutputPath(parsed.outputPath, parsed.format);

  try {
    await writeOutputFile(outputPath, output, { overwrite: parsed.overwrite });
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(`parse output file already exists: ${outputPath}`);
    }
    throw error;
  }

  process.stdout.write(`${outputPath}\n`);
  return 0;
}

export function parseParseCommand(args: readonly string[]): ParsedParseCommand {
  const inputPath = args[0];

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError("parse requires an input file");
  }

  let provider: ParserProvider | undefined;
  let format: ParseOutputFormat = "markdown";
  let pages: string | undefined;
  let tier: LlamaParseTier | undefined;
  let version: string | undefined;
  let prompt: string | undefined;
  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--format") {
      format = readFormat(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--pages") {
      pages = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--tier") {
      tier = readTier(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--version") {
      version = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--prompt") {
      prompt = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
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

    throw new CliUsageError(`unknown parse option: ${option}`);
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

  if (prompt && tier === "fast") {
    throw new CliUsageError("--prompt requires a non-fast --tier");
  }

  if (outputPath) {
    validateOutputPath(outputPath, format);
  }

  return {
    inputPath,
    provider,
    format,
    pages,
    tier,
    version,
    prompt,
    outputPath,
    overwrite,
  };
}

export function formatParseResult(
  result: ParsedDocument,
  format: ParseOutputFormat,
): string {
  if (format === "json") {
    return `${JSON.stringify(result, null, 2)}\n`;
  }

  const content = format === "markdown" ? result.markdown : result.text;

  if (!content) {
    throw new Error(`parser returned no ${format} content`);
  }

  return content.endsWith("\n") ? content : `${content}\n`;
}

function readProvider(value: string): ParserProvider {
  if (!(parserProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown parser provider: ${value}`);
  }

  return value as ParserProvider;
}

function readFormat(value: string): ParseOutputFormat {
  if (!(parseOutputFormats as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--format must be one of: ${parseOutputFormats.join(", ")}`,
    );
  }

  return value as ParseOutputFormat;
}

function readTier(value: string): LlamaParseTier {
  if (!(llamaParseTiers as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--tier must be one of: ${llamaParseTiers.join(", ")}`,
    );
  }

  return value as LlamaParseTier;
}

function readNonEmptyOption(value: string, option: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new CliUsageError(`${option} must not be empty`);
  }

  return normalized;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (value === undefined || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function validateOutputPath(value: string, format: ParseOutputFormat): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new CliUsageError("--out must not be empty");
  }

  const expectedExtension = {
    markdown: ".md",
    text: ".txt",
    json: ".json",
  } satisfies Record<ParseOutputFormat, string>;
  const extension = extname(normalized).toLowerCase();

  if (extension !== expectedExtension[format]) {
    throw new CliUsageError(
      `--out must use ${expectedExtension[format]} for ${format} output`,
    );
  }

  return resolve(normalized);
}
