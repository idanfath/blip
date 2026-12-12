import { extname } from "node:path";
import {
  llamaParseTiers,
  parserProviders,
  type LlamaParseTier,
  type ParserProvider,
} from "@src/services/parser/index.ts";
import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";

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
  useDocOrientationClassify?: boolean;
  useDocUnwarping?: boolean;
  useChartRecognition?: boolean;
  outputPath?: string;
  imageOutputDir?: string;
  overwrite: boolean;
};

export function parseParseCommand(args: readonly string[]): ParsedParseCommand {
  const inputPath = args[0];

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError("parse requires an input file");
  }

  const parsed = readOptions(inputPath, args);
  validateOptions(parsed);
  return parsed;
}

function readOptions(
  inputPath: string,
  args: readonly string[],
): ParsedParseCommand {
  const parsed: ParsedParseCommand = {
    inputPath,
    provider: undefined,
    format: "markdown",
    pages: undefined,
    tier: undefined,
    version: undefined,
    prompt: undefined,
    useDocOrientationClassify: undefined,
    useDocUnwarping: undefined,
    useChartRecognition: undefined,
    outputPath: undefined,
    imageOutputDir: undefined,
    overwrite: false,
  };

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    switch (option) {
      case "--force":
        parsed.overwrite = true;
        break;
      case "--orientation-classify":
        parsed.useDocOrientationClassify = true;
        break;
      case "--unwarp":
        parsed.useDocUnwarping = true;
        break;
      case "--chart-recognition":
        parsed.useChartRecognition = true;
        break;
      default:
        readValueOption(parsed, args, index);
        index += 1;
    }
  }
  return parsed;
}

function readValueOption(
  parsed: ParsedParseCommand,
  args: readonly string[],
  index: number,
): void {
  const option = args[index];
  switch (option) {
    case "--provider":
      parsed.provider = readProvider(readOptionValue(args, index + 1, option));
      break;
    case "--format":
      parsed.format = readFormat(readOptionValue(args, index + 1, option));
      break;
    case "--tier":
      parsed.tier = readTier(readOptionValue(args, index + 1, option));
      break;
    case "--pages":
      parsed.pages = readOptionValue(args, index + 1, option).trim();
      break;
    case "--version":
      parsed.version = readOptionValue(args, index + 1, option).trim();
      break;
    case "--prompt":
      parsed.prompt = readOptionValue(args, index + 1, option).trim();
      break;
    case "--out":
      parsed.outputPath = readOptionValue(args, index + 1, option);
      break;
    case "--images":
      parsed.imageOutputDir = readOptionValue(args, index + 1, option);
      break;
    default:
      throw new CliUsageError(`unknown parse option: ${option}`);
  }
}

function validateOptions(parsed: ParsedParseCommand): void {
  const { overwrite, outputPath, imageOutputDir, format } = parsed;
  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

  if (imageOutputDir !== undefined && !outputPath) {
    throw new CliUsageError("--images requires --out");
  }

  if (imageOutputDir !== undefined && format === "text") {
    throw new CliUsageError("--images requires markdown or json output");
  }

  validateProviderOptions(parsed);
  if (outputPath) {
    validateOutputPath(outputPath, format);
  }
}

function validateProviderOptions({
  provider,
  format,
  pages,
  tier,
  version,
  prompt,
  useDocOrientationClassify,
  useDocUnwarping,
  useChartRecognition,
  imageOutputDir,
}: ParsedParseCommand): void {
  if (
    (tier !== undefined || version !== undefined || prompt !== undefined) &&
    provider !== "llamaparse"
  ) {
    throw new CliUsageError(
      "--tier, --version, and --prompt require --provider llamaparse",
    );
  }

  if (
    (useDocOrientationClassify !== undefined ||
      useDocUnwarping !== undefined ||
      useChartRecognition !== undefined) &&
    provider !== "paddleocr"
  ) {
    throw new CliUsageError(
      "--orientation-classify, --unwarp, and --chart-recognition require --provider paddleocr",
    );
  }

  if (
    provider === "markitdown" &&
    (pages !== undefined || imageOutputDir !== undefined)
  ) {
    throw new CliUsageError("MarkItDown does not support --pages or --images");
  }

  if (prompt && tier === "fast") {
    throw new CliUsageError("--prompt requires a non-fast --tier");
  }

  if (tier === "fast" && format === "markdown") {
    throw new CliUsageError("--tier fast requires text or json output");
  }

  if (imageOutputDir !== undefined && tier === "fast") {
    throw new CliUsageError("--images requires a non-fast --tier");
  }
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

function validateOutputPath(value: string, format: ParseOutputFormat): void {
  const expectedExtension = {
    markdown: ".md",
    text: ".txt",
    json: ".json",
  } satisfies Record<ParseOutputFormat, string>;
  const extension = extname(value.trim()).toLowerCase();

  if (extension !== expectedExtension[format]) {
    throw new CliUsageError(
      `--out must use ${expectedExtension[format]} for ${format} output`,
    );
  }
}
