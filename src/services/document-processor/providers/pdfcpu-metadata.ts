import { copyFile, rm } from "node:fs/promises";

import type {
  PdfEditor,
  PdfMetadataTransformResult,
  RemovePdfMetadataRequest,
  SetPdfMetadataRequest,
} from "../types.ts";
import {
  commitPdfOutput,
  preparePdfOutput,
  validatePdfInput,
  validatePdfOutput,
} from "./pdf-files.ts";

type Execute = (args: readonly string[], label: string) => Promise<void>;

export async function setPdfMetadata(
  request: SetPdfMetadataRequest,
  inspect: PdfEditor["inspect"],
  execute: Execute,
): Promise<PdfMetadataTransformResult> {
  const startedAt = performance.now();
  const input = await validatePdfInput(request.inputPath);
  const update = validateMetadataUpdate(request);
  const prepared = await preparePdfOutput(input.path, request, "metadata");

  try {
    await copyFile(input.path, prepared.temporaryPath);

    if (update.properties.length > 0) {
      await execute(
        ["properties", "add", prepared.temporaryPath, ...update.properties],
        "pdfcpu metadata properties",
      );
    }

    if (update.keywords !== undefined) {
      // pdfcpu exits 1 when removing keywords from a PDF that has none
      const current = await inspect({ inputPath: input.path });
      if (current.keywords.length > 0) {
        await execute(
          ["keywords", "remove", prepared.temporaryPath],
          "pdfcpu metadata keywords",
        );
      }

      if (update.keywords.length > 0) {
        await execute(
          ["keywords", "add", prepared.temporaryPath, ...update.keywords],
          "pdfcpu metadata keywords",
        );
      }
    }

    const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
    await commitPdfOutput(prepared, request.overwrite === true);

    return {
      provider: "pdfcpu",
      operation: "metadata-set",
      inputPath: input.path,
      outputPath: prepared.outputPath,
      sizeBytes,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    await rm(prepared.temporaryPath, { force: true });
  }
}

export async function removePdfMetadata(
  request: RemovePdfMetadataRequest,
  inspect: PdfEditor["inspect"],
  execute: Execute,
): Promise<PdfMetadataTransformResult> {
  const startedAt = performance.now();
  const input = await validatePdfInput(request.inputPath);
  const removal = validateMetadataRemoval(request);
  const currentMetadata = removal.allProperties
    ? await inspect({ inputPath: input.path })
    : undefined;
  const prepared = await preparePdfOutput(
    input.path,
    request,
    "metadata-removed",
  );

  try {
    await copyFile(input.path, prepared.temporaryPath);

    const standardProperties = removal.allProperties
      ? [
          ...(currentMetadata?.title ? ["Title"] : []),
          ...(currentMetadata?.author ? ["Author"] : []),
          ...(currentMetadata?.subject ? ["Subject"] : []),
        ]
      : removal.properties.filter(isStandardMetadataProperty);

    for (const property of standardProperties) {
      await execute(
        ["properties", "remove", prepared.temporaryPath, property],
        "pdfcpu metadata properties",
      );
    }

    if (
      removal.allProperties &&
      Object.keys(currentMetadata?.properties ?? {}).length > 0
    ) {
      await execute(
        ["properties", "remove", prepared.temporaryPath],
        "pdfcpu metadata properties",
      );
    } else {
      const customProperties = removal.properties.filter(
        (property) => !isStandardMetadataProperty(property),
      );

      if (customProperties.length > 0) {
        await execute(
          ["properties", "remove", prepared.temporaryPath, ...customProperties],
          "pdfcpu metadata properties",
        );
      }
    }

    if (
      removal.keywords &&
      (!currentMetadata || currentMetadata.keywords.length > 0)
    ) {
      await execute(
        ["keywords", "remove", prepared.temporaryPath],
        "pdfcpu metadata keywords",
      );
    }

    const sizeBytes = await validatePdfOutput(prepared.temporaryPath);
    await commitPdfOutput(prepared, request.overwrite === true);

    return {
      provider: "pdfcpu",
      operation: "metadata-remove",
      inputPath: input.path,
      outputPath: prepared.outputPath,
      sizeBytes,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    await rm(prepared.temporaryPath, { force: true });
  }
}

function validateMetadataUpdate(request: SetPdfMetadataRequest): {
  properties: string[];
  keywords?: string[];
} {
  const properties: string[] = [];

  for (const [name, value] of [
    ["Title", request.title],
    ["Author", request.author],
    ["Subject", request.subject],
  ] as const) {
    if (value !== undefined) {
      properties.push(`${name} = ${validateMetadataValue(value, name)}`);
    }
  }

  for (const [name, value] of Object.entries(request.properties ?? {})) {
    const normalizedName = validateMetadataPropertyName(name);

    if (isStandardMetadataProperty(normalizedName)) {
      throw new TypeError(
        `PDF metadata property ${normalizedName} must use its dedicated field`,
      );
    }

    properties.push(
      `${normalizedName} = ${validateMetadataValue(value, normalizedName)}`,
    );
  }

  const keywords =
    request.keywords === undefined
      ? undefined
      : deduplicateMetadataValues(request.keywords, "keyword");

  if (properties.length === 0 && keywords === undefined) {
    throw new TypeError(
      "PDF metadata set requires at least one metadata value",
    );
  }

  return { properties, ...(keywords !== undefined ? { keywords } : {}) };
}

function validateMetadataRemoval(request: RemovePdfMetadataRequest): {
  allProperties: boolean;
  keywords: boolean;
  properties: string[];
} {
  const hasSpecificRemoval =
    request.title === true ||
    request.author === true ||
    request.subject === true ||
    request.keywords === true ||
    (request.properties?.length ?? 0) > 0;

  if (request.all === true && hasSpecificRemoval) {
    throw new TypeError(
      "PDF metadata all removal cannot be combined with specific metadata fields",
    );
  }

  if (request.all === true) {
    return { allProperties: true, keywords: true, properties: [] };
  }

  const properties = [
    ...(request.title === true ? ["Title"] : []),
    ...(request.author === true ? ["Author"] : []),
    ...(request.subject === true ? ["Subject"] : []),
    ...(request.properties ?? []).map(validateMetadataPropertyName),
  ];
  const uniqueProperties = [
    ...new Map(
      properties.map((name) => [name.toLowerCase(), name] as const),
    ).values(),
  ];

  if (uniqueProperties.length === 0 && request.keywords !== true) {
    throw new TypeError(
      "PDF metadata remove requires at least one metadata field",
    );
  }

  return {
    allProperties: false,
    keywords: request.keywords === true,
    properties: uniqueProperties,
  };
}

function isStandardMetadataProperty(value: string): boolean {
  return ["title", "author", "subject"].includes(value.toLowerCase());
}

function validateMetadataPropertyName(value: string): string {
  const name = value.trim();

  if (!name || name.includes("=") || name.includes("\0")) {
    throw new TypeError(
      "PDF metadata property name must be non-empty and exclude =",
    );
  }

  return name;
}

function validateMetadataValue(value: string, label: string): string {
  const normalized = value.trim();

  if (!normalized || normalized.includes("\0")) {
    throw new TypeError(`PDF metadata ${label} must not be empty`);
  }

  return normalized;
}

function deduplicateMetadataValues(
  values: readonly string[],
  label: string,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const normalized = validateMetadataValue(value, label);
    const key = normalized.toLocaleLowerCase("en");

    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }

  return result;
}
