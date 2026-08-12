import { createBlip } from "@src/bootstrap.ts";
import {
  documentCompressionLevels,
  pdfRenderFormats,
  type DocumentCompressionLevel,
  type InspectPdfResult,
  type PdfRenderFormat,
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
    case "render": {
      const result = await processor.render({
        inputPath: parsed.inputPath,
        outputDir: parsed.outputDir,
        format: parsed.format,
        dpi: parsed.dpi,
        quality: parsed.quality,
        pages: parsed.pages,
      });
      process.stdout.write(`${result.outputPaths.join("\n")}\n`);
      return 0;
    }
    case "inspect": {
      const result = await processor.inspect({ inputPath: parsed.inputPath });
      process.stdout.write(
        parsed.json
          ? formatPdfInspectionJson(result)
          : formatPdfInspection(result),
      );
      return 0;
    }
    case "validate": {
      const result = await processor.validate({
        inputPath: parsed.inputPath,
        mode: parsed.strict ? "strict" : "relaxed",
      });
      process.stdout.write(`valid (${result.mode}): ${result.inputPath}\n`);
      return 0;
    }
    case "metadata": {
      if (parsed.action === "read") {
        const result = await processor.metadata({
          inputPath: parsed.inputPath,
        });
        process.stdout.write(
          parsed.json
            ? formatPdfMetadataJson(result)
            : formatPdfMetadata(result),
        );
        return 0;
      }

      if (parsed.action === "set") {
        const result = await processor.setMetadata({
          inputPath: parsed.inputPath,
          title: parsed.title,
          author: parsed.author,
          subject: parsed.subject,
          keywords: parsed.keywords,
          properties: parsed.properties,
          outputPath: parsed.outputPath,
          overwrite: parsed.overwrite,
          replace: parsed.replace,
        });
        process.stdout.write(`${result.outputPath}\n`);
        return 0;
      }

      const result = await processor.removeMetadata({
        inputPath: parsed.inputPath,
        title: parsed.title,
        author: parsed.author,
        subject: parsed.subject,
        keywords: parsed.keywords,
        properties: parsed.properties,
        all: parsed.all,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        replace: parsed.replace,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "extract": {
      const result = await processor.extract({
        inputPath: parsed.inputPath,
        pages: parsed.pages,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "remove": {
      const result = await processor.remove({
        inputPath: parsed.inputPath,
        pages: parsed.pages,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        replace: parsed.replace,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "reorder": {
      const result = await processor.reorder({
        inputPath: parsed.inputPath,
        pages: parsed.pages,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        replace: parsed.replace,
      });
      process.stdout.write(`${result.outputPath}\n`);
      return 0;
    }
    case "create": {
      const result = await processor.create({
        inputPaths: parsed.inputPaths,
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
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
      return parseExtract(operationArgs);
    case "remove":
      return parseRemove(operationArgs);
    case "reorder":
      return parseReorder(operationArgs);
    case "create":
      return parseCreate(operationArgs);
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
      outputDir = readOptionValue(args, index, option);
      index += 1;
      continue;
    }

    if (option === "--format") {
      format = readRenderFormat(readOptionValue(args, index, option));
      index += 1;
      continue;
    }

    if (option === "--dpi") {
      dpi = readBoundedInteger(
        readOptionValue(args, index, option),
        option,
        1,
        1200,
      );
      index += 1;
      continue;
    }

    if (option === "--quality") {
      quality = readBoundedInteger(
        readOptionValue(args, index, option),
        option,
        1,
        100,
      );
      index += 1;
      continue;
    }

    if (option === "--pages") {
      pages = readPages(readOptionValue(args, index, option));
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
  let title = false;
  let author = false;
  let subject = false;
  let keywords = false;
  let all = false;
  const properties: string[] = [];
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--title") {
      title = true;
      continue;
    }
    if (option === "--author") {
      author = true;
      continue;
    }
    if (option === "--subject") {
      subject = true;
      continue;
    }
    if (option === "--keywords") {
      keywords = true;
      continue;
    }
    if (option === "--all") {
      all = true;
      continue;
    }
    if (option === "--property") {
      properties.push(
        readMetadataPropertyName(readOptionValue(args, index, option)),
      );
      index += 1;
      continue;
    }
    if (option === "--out") {
      outputPath = readOptionValue(args, index, option);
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

  if (outputPath && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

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

function parseExtract(args: readonly string[]): ParsedExtractPdfCommand {
  const inputPath = readInput(args, "extract");
  let pages: string | undefined;
  const destination = parseDestination(args.slice(1), (option, value) => {
    if (option === "--pages") {
      pages = readPages(value);
      return true;
    }
    return false;
  });

  if (!pages) {
    throw new CliUsageError("PDF extract requires --pages <selection>");
  }

  if (destination.replace) {
    throw new CliUsageError("--replace is not supported for PDF extract");
  }

  return {
    operation: "extract",
    inputPath,
    pages,
    outputPath: destination.outputPath,
    overwrite: destination.overwrite,
  };
}

function parseRemove(args: readonly string[]): ParsedRemovePdfCommand {
  const parsed = parsePageTransform("remove", args);
  return { operation: "remove", ...parsed };
}

function parseReorder(args: readonly string[]): ParsedReorderPdfCommand {
  const parsed = parsePageTransform("reorder", args);
  return { operation: "reorder", ...parsed };
}

function parsePageTransform(
  operation: "remove" | "reorder",
  args: readonly string[],
): Omit<ParsedRemovePdfCommand, "operation"> {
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

  return { inputPath, pages, ...destination };
}

function parseCreate(args: readonly string[]): ParsedCreatePdfCommand {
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
      throw new CliUsageError(`unknown PDF create option: ${value}`);
    }

    if (value) {
      inputPaths.push(value);
    }
  }

  if (inputPaths.length === 0) {
    throw new CliUsageError(
      "PDF create requires at least one image or directory",
    );
  }

  if (!outputPath) {
    throw new CliUsageError("PDF create requires --out <file.pdf>");
  }

  return { operation: "create", inputPaths, outputPath, overwrite };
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

export function formatPdfInspection(result: InspectPdfResult): string {
  const lines = [
    `PDF: ${result.inputPath}`,
    `Version: ${result.version}`,
    `Pages: ${result.pageCount}`,
    `Page sizes: ${result.pageSizes
      .map(
        (size) => `${formatNumber(size.width)}×${formatNumber(size.height)} pt`,
      )
      .join(", ")}`,
    `Size: ${formatByteSize(result.sizeBytes)}`,
    `Encrypted: ${formatBoolean(result.encrypted)}`,
    `Linearized: ${formatBoolean(result.linearized)}`,
    `Bookmarks: ${formatBoolean(result.bookmarks)}`,
    `Form: ${formatBoolean(result.form)}`,
    `Signatures: ${formatBoolean(result.signatures)}`,
  ];

  for (const [label, value] of [
    ["Title", result.title],
    ["Author", result.author],
    ["Subject", result.subject],
    ["Producer", result.producer],
    ["Creator", result.creator],
    ["Created", result.creationDate],
    ["Modified", result.modificationDate],
  ] as const) {
    if (value) {
      lines.push(`${label}: ${value}`);
    }
  }

  if (result.keywords.length > 0) {
    lines.push(`Keywords: ${result.keywords.join(", ")}`);
  }

  for (const [name, value] of Object.entries(result.properties)) {
    lines.push(`Property ${name}: ${value}`);
  }

  return `${lines.join("\n")}\n`;
}

export function formatPdfInspectionJson(result: InspectPdfResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

export function formatPdfMetadata(result: InspectPdfResult): string {
  const lines = [`PDF: ${result.inputPath}`];

  for (const [label, value] of [
    ["Title", result.title],
    ["Author", result.author],
    ["Subject", result.subject],
    ["Producer", result.producer],
    ["Creator", result.creator],
    ["Created", result.creationDate],
    ["Modified", result.modificationDate],
  ] as const) {
    if (value) {
      lines.push(`${label}: ${value}`);
    }
  }

  lines.push(
    `Keywords: ${result.keywords.length > 0 ? result.keywords.join(", ") : "none"}`,
  );

  const properties = Object.entries(result.properties);
  if (properties.length === 0) {
    lines.push("Properties: none");
  } else {
    lines.push("Properties:");
    for (const [name, value] of properties) {
      lines.push(`  ${name} = ${value}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function formatPdfMetadataJson(result: InspectPdfResult): string {
  return `${JSON.stringify(
    {
      provider: result.provider,
      inputPath: result.inputPath,
      title: result.title,
      author: result.author,
      subject: result.subject,
      producer: result.producer,
      creator: result.creator,
      creationDate: result.creationDate,
      modificationDate: result.modificationDate,
      keywords: result.keywords,
      properties: result.properties,
    },
    null,
    2,
  )}\n`;
}

function readPages(value: string): string {
  const pages = value.trim();

  if (!pages) {
    throw new CliUsageError("--pages must not be empty");
  }

  return pages;
}

function formatBoolean(value: boolean): "yes" | "no" {
  return value ? "yes" : "no";
}

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.00$/, "");
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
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
