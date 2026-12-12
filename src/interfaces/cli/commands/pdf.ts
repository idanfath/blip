import { createBlip } from "@src/bootstrap.ts";
import type {
  DocumentProcessorService,
  InspectPdfResult,
} from "@src/services/document-processor/index.ts";
import {
  parsePdfCommand,
  type ParsedPdfCommand,
  type ParsedMetadataPdfCommand,
} from "./pdf-options.ts";

export * from "./pdf-options.ts";

export async function runPdf(args: readonly string[]): Promise<number> {
  const parsed = parsePdfCommand(args);
  const output = await executePdf(createBlip().documentProcessor, parsed);
  process.stdout.write(output);
  return 0;
}

async function executePdf(
  processor: DocumentProcessorService,
  parsed: ParsedPdfCommand,
): Promise<string> {
  switch (parsed.operation) {
    case "inspect": {
      const result = await processor.inspect({ inputPath: parsed.inputPath });
      return parsed.json
        ? formatPdfInspectionJson(result)
        : formatPdfInspection(result);
    }
    case "validate": {
      const result = await processor.validate({
        inputPath: parsed.inputPath,
        mode: parsed.strict ? "strict" : "relaxed",
      });
      return `valid (${result.mode}): ${result.inputPath}\n`;
    }
    case "metadata":
      return executeMetadata(processor, parsed);
    case "render":
      return formatPaths(await processor.render(pdfRequest(parsed)));
    case "split":
      return formatPaths(await processor.split(pdfRequest(parsed)));
    case "compress":
      return formatPaths(await processor.compress(pdfRequest(parsed)));
    case "extract":
      return formatPaths(await processor.extract(pdfRequest(parsed)));
    case "remove":
    case "reorder":
      return formatPaths(await processor[parsed.operation](pdfRequest(parsed)));
    case "create":
    case "merge":
      return formatPaths(await processor[parsed.operation](pdfRequest(parsed)));
    case "rotate":
      return formatPaths(await processor.rotate(pdfRequest(parsed)));
  }
}

function pdfRequest<T extends ParsedPdfCommand>({
  operation: _operation,
  ...request
}: T) {
  return request;
}

function formatPaths(
  result: { outputPath: string } | { outputPaths: readonly string[] },
): string {
  if ("outputPaths" in result) return `${result.outputPaths.join("\n")}\n`;
  return `${result.outputPath}\n`;
}

async function executeMetadata(
  processor: DocumentProcessorService,
  parsed: ParsedMetadataPdfCommand,
): Promise<string> {
  if (parsed.action === "read") {
    const result = await processor.metadata({ inputPath: parsed.inputPath });
    return parsed.json
      ? formatPdfMetadataJson(result)
      : formatPdfMetadata(result);
  }

  if (parsed.action === "set") {
    const { operation: _operation, action: _action, ...request } = parsed;
    return formatPaths(await processor.setMetadata(request));
  }

  const { operation: _operation, action: _action, ...request } = parsed;
  return formatPaths(await processor.removeMetadata(request));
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

  appendMetadataFields(lines, result);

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

  appendMetadataFields(lines, result);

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

function appendMetadataFields(lines: string[], result: InspectPdfResult): void {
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
}
