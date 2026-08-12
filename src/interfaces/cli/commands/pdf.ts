import { createBlip } from "@src/bootstrap.ts";
import {
  documentCompressionLevels,
  type DocumentCompressionLevel,
} from "@src/services/document-processor/index.ts";

import { CliUsageError } from "../errors.ts";

type ParsedPdfDestination = {
  outputPath?: string;
  overwrite: boolean;
  replace: boolean;
};

export type ParsedCompressPdfCommand = ParsedPdfDestination & {
  operation: "compress";
  inputPath: string;
  level: DocumentCompressionLevel;
};

export type ParsedMergePdfCommand = {
  operation: "merge";
  inputPaths: string[];
  outputPath: string;
  overwrite: boolean;
};

export type ParsedSplitPdfCommand = {
  operation: "split";
  inputPath: string;
  outputDir?: string;
  span: number;
};

export type ParsedRotatePdfCommand = ParsedPdfDestination & {
  operation: "rotate";
  inputPath: string;
  degrees: number;
  pages?: string;
};

export type ParsedPdfCommand =
  | ParsedCompressPdfCommand
  | ParsedMergePdfCommand
  | ParsedSplitPdfCommand
  | ParsedRotatePdfCommand;

export async function runPdf(args: readonly string[]): Promise<number> {
  const parsed = parsePdfCommand(args);
  const processor = createBlip().documentProcessor;

  switch (parsed.operation) {
    case "compress": {
      const result = await processor.compress({
        inputPath: parsed.inputPath,
        level: parsed.level,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        replace: parsed.replace,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "merge": {
      const result = await processor.merge({
        inputPaths: parsed.inputPaths,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "split": {
      const result = await processor.split({
        inputPath: parsed.inputPath,
        outputDir: parsed.outputDir,
        span: parsed.span,
      });
      process.stdout.write(`${result.outputPaths.join("\n")}\n`);
      return 0;
    }
    case "rotate": {
      const result = await processor.rotate({
        inputPath: parsed.inputPath,
        degrees: parsed.degrees,
        pages: parsed.pages,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        replace: parsed.replace,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
  }
}

export function parsePdfCommand(args: readonly string[]): ParsedPdfCommand {
  const operation = args[0];

  if (!operation) {
    throw new CliUsageError(
      "PDF operation is required: compress, merge, split, rotate",
    );
  }

  const operationArgs = args.slice(1);

  switch (operation) {
    case "compress":
      return parseCompress(operationArgs);
    case "merge":
      return parseMerge(operationArgs);
    case "split":
      return parseSplit(operationArgs);
    case "rotate":
      return parseRotate(operationArgs);
    default:
      throw new CliUsageError(`unknown PDF operation: ${operation}`);
  }
}

function parseCompress(args: readonly string[]): ParsedCompressPdfCommand {
  const inputPath = readInput(args, "compress");
  let level: DocumentCompressionLevel = "balanced";
  const destination = parseDestination(args.slice(1), (option, value) => {
    if (option === "--level") {
      level = readCompressionLevel(value);
      return true;
    }
    return false;
  });

  return { operation: "compress", inputPath, level, ...destination };
}

function parseMerge(args: readonly string[]): ParsedMergePdfCommand {
  const inputPaths: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];

    if (value === "--out") {
      outputPath = readOptionValue(args, index, value);
      index += 1;
      continue;
    }

    if (value === "--force") {
      overwrite = true;
      continue;
    }

    if (value?.startsWith("-")) {
      throw new CliUsageError(`unknown PDF merge option: ${value}`);
    }

    if (value) {
      inputPaths.push(value);
    }
  }

  if (inputPaths.length < 2) {
    throw new CliUsageError("PDF merge requires at least two input files");
  }

  if (!outputPath) {
    throw new CliUsageError("PDF merge requires --out <file.pdf>");
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

  return { operation: "merge", inputPaths, outputPath, overwrite };
}

function parseSplit(args: readonly string[]): ParsedSplitPdfCommand {
  const inputPath = readInput(args, "split");
  let outputDir: string | undefined;
  let span = 1;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--dir") {
      outputDir = readOptionValue(args, index, option);
      index += 1;
      continue;
    }

    if (option === "--span") {
      span = readPositiveInteger(readOptionValue(args, index, option), option);
      index += 1;
      continue;
    }

    throw new CliUsageError(`unknown PDF split option: ${option}`);
  }

  return { operation: "split", inputPath, outputDir, span };
}

function parseRotate(args: readonly string[]): ParsedRotatePdfCommand {
  const inputPath = readInput(args, "rotate");
  let degrees: number | undefined;
  let pages: string | undefined;
  const destination = parseDestination(args.slice(1), (option, value) => {
    if (option === "--degrees") {
      degrees = readRotation(value);
      return true;
    }

    if (option === "--pages") {
      pages = value.trim();
      if (!pages) {
        throw new CliUsageError("--pages must not be empty");
      }
      return true;
    }

    return false;
  });

  if (degrees === undefined) {
    throw new CliUsageError("PDF rotate requires --degrees <multiple-of-90>");
  }

  return { operation: "rotate", inputPath, degrees, pages, ...destination };
}

function parseDestination(
  args: readonly string[],
  parseSpecific: (option: string, value: string) => boolean,
): ParsedPdfDestination {
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--replace") {
      replace = true;
      continue;
    }

    const value = readOptionValue(args, index, option ?? "option");

    if (option === "--out") {
      outputPath = value;
      index += 1;
      continue;
    }

    if (option && parseSpecific(option, value)) {
      index += 1;
      continue;
    }

    throw new CliUsageError(`unknown PDF option: ${option}`);
  }

  if (outputPath && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

  return { outputPath, overwrite, replace };
}

function readInput(args: readonly string[], operation: string): string {
  const inputPath = args[0];

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError(`PDF ${operation} requires an input file`);
  }

  return inputPath;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index + 1];

  if (value === undefined || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function readCompressionLevel(value: string): DocumentCompressionLevel {
  if (!documentCompressionLevels.includes(value as DocumentCompressionLevel)) {
    throw new CliUsageError(
      `--level must be one of: ${documentCompressionLevels.join(", ")}`,
    );
  }

  return value as DocumentCompressionLevel;
}

function readPositiveInteger(value: string, option: string): number {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new CliUsageError(`${option} must be a positive integer`);
  }

  return parsed;
}

function readRotation(value: string): number {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed === 0 || parsed % 90 !== 0) {
    throw new CliUsageError("--degrees must be a non-zero multiple of 90");
  }

  return parsed;
}
