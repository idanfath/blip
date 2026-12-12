import {
  documentCompressionLevels,
  pdfRenderFormats,
  type DocumentCompressionLevel,
  type PdfRenderFormat,
} from "@src/services/document-processor/index.ts";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";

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

export type ParsedRenderPdfCommand = {
  operation: "render";
  inputPath: string;
  outputDir?: string;
  format: PdfRenderFormat;
  dpi: number;
  quality?: number;
  pages?: string;
};

export type ParsedInspectPdfCommand = {
  operation: "inspect";
  inputPath: string;
  json: boolean;
};

export type ParsedValidatePdfCommand = {
  operation: "validate";
  inputPath: string;
  strict: boolean;
};

export type ParsedMetadataPdfCommand =
  | {
      operation: "metadata";
      action: "read";
      inputPath: string;
      json: boolean;
    }
  | (ParsedPdfDestination & {
      operation: "metadata";
      action: "set";
      inputPath: string;
      title?: string;
      author?: string;
      subject?: string;
      keywords?: string[];
      properties?: Record<string, string>;
    })
  | (ParsedPdfDestination & {
      operation: "metadata";
      action: "remove";
      inputPath: string;
      title: boolean;
      author: boolean;
      subject: boolean;
      keywords: boolean;
      properties: string[];
      all: boolean;
    });

export type ParsedExtractPdfCommand = {
  operation: "extract";
  inputPath: string;
  pages: string;
  outputPath?: string;
  overwrite: boolean;
};

export type ParsedRemovePdfCommand = ParsedPdfDestination & {
  operation: "remove";
  inputPath: string;
  pages: string;
};

export type ParsedReorderPdfCommand = ParsedPdfDestination & {
  operation: "reorder";
  inputPath: string;
  pages: string;
};

export type ParsedCreatePdfCommand = {
  operation: "create";
  inputPaths: string[];
  outputPath: string;
  overwrite: boolean;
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
  | ParsedRenderPdfCommand
  | ParsedInspectPdfCommand
  | ParsedValidatePdfCommand
  | ParsedMetadataPdfCommand
  | ParsedExtractPdfCommand
  | ParsedRemovePdfCommand
  | ParsedReorderPdfCommand
  | ParsedCreatePdfCommand
  | ParsedMergePdfCommand
  | ParsedSplitPdfCommand
  | ParsedRotatePdfCommand;

export function parsePdfCommand(args: readonly string[]): ParsedPdfCommand {
  const operation = args[0];

  if (!operation) {
    throw new CliUsageError(
      "PDF operation is required: compress, render, inspect, validate, metadata, extract, remove, reorder, create, merge, split, rotate",
    );
  }

  const operationArgs = args.slice(1);

  switch (operation) {
    case "compress":
      return parseCompress(operationArgs);
    case "render":
      return parseRender(operationArgs);
    case "inspect":
      return parseInspect(operationArgs);
    case "validate":
      return parseValidate(operationArgs);
    case "metadata":
      return parseMetadata(operationArgs);
    case "extract":
    case "remove":
    case "reorder":
      return parsePageTransform(operation, operationArgs);
    case "create":
    case "merge":
      return parseAggregate(operation, operationArgs);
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

function parseRender(args: readonly string[]): ParsedRenderPdfCommand {
  const inputPath = readInput(args, "render");
  let outputDir: string | undefined;
  let format: PdfRenderFormat = "png";
  let dpi = 150;
  let quality: number | undefined;
  let pages: string | undefined;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--dir") {
      outputDir = readOptionValue(args, index + 1, option);
      index += 1;
      continue;
    }

    if (option === "--format") {
      format = readRenderFormat(readOptionValue(args, index + 1, option));
      index += 1;
      continue;
    }

    if (option === "--dpi") {
      dpi = readBoundedInteger(
        readOptionValue(args, index + 1, option),
        option,
        1,
        1200,
      );
      index += 1;
      continue;
    }

    if (option === "--quality") {
      quality = readBoundedInteger(
        readOptionValue(args, index + 1, option),
        option,
        1,
        100,
      );
      index += 1;
      continue;
    }

    if (option === "--pages") {
      pages = readPages(readOptionValue(args, index + 1, option));
      index += 1;
      continue;
    }

    throw new CliUsageError(`unknown PDF render option: ${option}`);
  }

  if (format === "png" && quality !== undefined) {
    throw new CliUsageError("--quality is supported only with --format jpeg");
  }

  return {
    operation: "render",
    inputPath,
    outputDir,
    format,
    dpi,
    quality,
    pages,
  };
}

function parseInspect(args: readonly string[]): ParsedInspectPdfCommand {
  const inputPath = readInput(args, "inspect");
  let json = false;

  for (const option of args.slice(1)) {
    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown PDF inspect option: ${option}`);
  }

  return { operation: "inspect", inputPath, json };
}

function parseValidate(args: readonly string[]): ParsedValidatePdfCommand {
  const inputPath = readInput(args, "validate");
  let strict = false;

  for (const option of args.slice(1)) {
    if (option === "--strict") {
      strict = true;
      continue;
    }

    throw new CliUsageError(`unknown PDF validate option: ${option}`);
  }

  return { operation: "validate", inputPath, strict };
}

function parseMetadata(args: readonly string[]): ParsedMetadataPdfCommand {
  if (args[0] === "set") {
    return parseMetadataSet(args.slice(1));
  }

  if (args[0] === "remove") {
    return parseMetadataRemove(args.slice(1));
  }

  const inputPath = readInput(args, "metadata");
  let json = false;

  for (const option of args.slice(1)) {
    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown PDF metadata option: ${option}`);
  }

  return { operation: "metadata", action: "read", inputPath, json };
}

function parseMetadataSet(args: readonly string[]): ParsedMetadataPdfCommand {
  const inputPath = readInput(args, "metadata set");
  let title: string | undefined;
  let author: string | undefined;
  let subject: string | undefined;
  let keywords: string[] | undefined;
  let properties: Record<string, string> | undefined;
  const destination = parseDestination(args.slice(1), (option, value) => {
    if (option === "--title") {
      title = readMetadataText(value, option);
      return true;
    }

    if (option === "--author") {
      author = readMetadataText(value, option);
      return true;
    }

    if (option === "--subject") {
      subject = readMetadataText(value, option);
      return true;
    }

    if (option === "--keyword") {
      keywords ??= [];
      keywords.push(readMetadataText(value, option));
      return true;
    }

    if (option === "--property") {
      const [name, propertyValue] = readMetadataProperty(value);
      properties ??= {};
      properties[name] = propertyValue;
      return true;
    }

    return false;
  });

  if (
    title === undefined &&
    author === undefined &&
    subject === undefined &&
    keywords === undefined &&
    properties === undefined
  ) {
    throw new CliUsageError(
      "PDF metadata set requires --title, --author, --subject, --keyword, or --property",
    );
  }

  return {
    operation: "metadata",
    action: "set",
    inputPath,
    title,
    author,
    subject,
    keywords,
    properties,
    ...destination,
  };
}

function parseMetadataRemove(
  args: readonly string[],
): ParsedMetadataPdfCommand {
  const inputPath = readInput(args, "metadata remove");
  const fields = new Set<string>();
  const properties: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (
      option === "--title" ||
      option === "--author" ||
      option === "--subject" ||
      option === "--keywords" ||
      option === "--all"
    ) {
      fields.add(option);
      continue;
    }
    if (option === "--property") {
      properties.push(
        readMetadataPropertyName(readOptionValue(args, index + 1, option)),
      );
      index += 1;
      continue;
    }
    if (option === "--out") {
      outputPath = readOptionValue(args, index + 1, option);
      index += 1;
      continue;
    }
    if (option === "--force") {
      overwrite = true;
      continue;
    }
    if (option === "--replace") {
      replace = true;
      continue;
    }

    throw new CliUsageError(`unknown PDF metadata remove option: ${option}`);
  }

  validateDestination({ outputPath, overwrite, replace });

  const title = fields.has("--title");
  const author = fields.has("--author");
  const subject = fields.has("--subject");
  const keywords = fields.has("--keywords");
  const all = fields.has("--all");
  const hasSpecific =
    title || author || subject || keywords || properties.length > 0;

  if (all && hasSpecific) {
    throw new CliUsageError(
      "--all cannot be combined with specific metadata fields",
    );
  }

  if (!all && !hasSpecific) {
    throw new CliUsageError(
      "PDF metadata remove requires --all or at least one metadata field",
    );
  }

  return {
    operation: "metadata",
    action: "remove",
    inputPath,
    title,
    author,
    subject,
    keywords,
    properties,
    all,
    outputPath,
    overwrite,
    replace,
  };
}

function parsePageTransform(
  operation: "extract" | "remove" | "reorder",
  args: readonly string[],
): ParsedExtractPdfCommand | ParsedRemovePdfCommand | ParsedReorderPdfCommand {
  const inputPath = readInput(args, operation);
  let pages: string | undefined;
  const destination = parseDestination(args.slice(1), (option, value) => {
    if (option === "--pages") {
      pages = readPages(value);
      return true;
    }
    return false;
  });

  if (!pages) {
    throw new CliUsageError(`PDF ${operation} requires --pages <selection>`);
  }

  if (operation === "extract") {
    if (destination.replace) {
      throw new CliUsageError("--replace is not supported for PDF extract");
    }
    return {
      operation,
      inputPath,
      pages,
      outputPath: destination.outputPath,
      overwrite: destination.overwrite,
    };
  }
  return { operation, inputPath, pages, ...destination };
}

function parseAggregate(
  operation: "create" | "merge",
  args: readonly string[],
): ParsedCreatePdfCommand | ParsedMergePdfCommand {
  const inputPaths: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];

    if (value === "--out") {
      outputPath = readOptionValue(args, index + 1, value);
      index += 1;
      continue;
    }

    if (value === "--force") {
      overwrite = true;
      continue;
    }

    if (value?.startsWith("-")) {
      throw new CliUsageError(`unknown PDF ${operation} option: ${value}`);
    }

    if (value) {
      inputPaths.push(value);
    }
  }

  if (operation === "create" && inputPaths.length === 0) {
    throw new CliUsageError(
      "PDF create requires at least one image or directory",
    );
  }

  if (operation === "merge" && inputPaths.length < 2) {
    throw new CliUsageError("PDF merge requires at least two input files");
  }
  if (!outputPath) {
    throw new CliUsageError(`PDF ${operation} requires --out <file.pdf>`);
  }
  return { operation, inputPaths, outputPath, overwrite };
}

function parseSplit(args: readonly string[]): ParsedSplitPdfCommand {
  const inputPath = readInput(args, "split");
  let outputDir: string | undefined;
  let span = 1;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--dir") {
      outputDir = readOptionValue(args, index + 1, option);
      index += 1;
      continue;
    }

    if (option === "--span") {
      span = readPositiveInteger(
        readOptionValue(args, index + 1, option),
        option,
      );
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
      pages = readPages(value);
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

    const value = readOptionValue(args, index + 1, option ?? "option");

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

  validateDestination({ outputPath, overwrite, replace });

  return { outputPath, overwrite, replace };
}

function readInput(args: readonly string[], operation: string): string {
  const inputPath = args[0];

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError(`PDF ${operation} requires an input file`);
  }

  return inputPath;
}

function readPages(value: string): string {
  const pages = value.trim();

  if (!pages) {
    throw new CliUsageError("--pages must not be empty");
  }

  return pages;
}

function readRenderFormat(value: string): PdfRenderFormat {
  if (!pdfRenderFormats.includes(value as PdfRenderFormat)) {
    throw new CliUsageError(
      `--format must be one of: ${pdfRenderFormats.join(", ")}`,
    );
  }

  return value as PdfRenderFormat;
}

function readBoundedInteger(
  value: string,
  option: string,
  minimum: number,
  maximum: number,
): number {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new CliUsageError(
      `${option} must be an integer from ${minimum} to ${maximum}`,
    );
  }

  return parsed;
}

function readMetadataText(value: string, option: string): string {
  const normalized = value.trim();

  if (!normalized || normalized.includes("\0")) {
    throw new CliUsageError(`${option} must not be empty`);
  }

  return normalized;
}

function readMetadataProperty(value: string): [string, string] {
  const separator = value.indexOf("=");

  if (separator <= 0) {
    throw new CliUsageError("--property must use name=value");
  }

  const name = readMetadataPropertyName(value.slice(0, separator));
  const propertyValue = readMetadataText(
    value.slice(separator + 1),
    "--property value",
  );
  return [name, propertyValue];
}

function readMetadataPropertyName(value: string): string {
  const normalized = value.trim();

  if (!normalized || normalized.includes("=") || normalized.includes("\0")) {
    throw new CliUsageError(
      "--property name must be non-empty and must not contain =",
    );
  }

  return normalized;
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
function validateDestination({
  outputPath,
  overwrite,
  replace,
}: ParsedPdfDestination): void {
  if (outputPath && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }
}
