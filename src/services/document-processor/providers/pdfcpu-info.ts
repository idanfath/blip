import type { InspectPdfResult } from "../types.ts";

export function parsePdfInfo(
  value: string,
  inputPath: string,
  sizeBytes: number,
  durationMs: number,
): InspectPdfResult {
  let payload: unknown;

  try {
    payload = JSON.parse(value);
  } catch {
    throw new Error("pdfcpu info returned invalid JSON");
  }

  if (
    !isRecord(payload) ||
    !Array.isArray(payload.infos) ||
    payload.infos.length !== 1
  ) {
    throw new Error("pdfcpu info returned an invalid response");
  }

  const info = payload.infos[0];

  if (!isRecord(info)) {
    throw new Error("pdfcpu info returned an invalid response");
  }

  const version = readRequiredString(info.version, "version");
  const pageCount = readPositiveInteger(info.pageCount, "page count");
  const pageSizes = readPageSizes(info.pageSizes);

  return {
    provider: "pdfcpu",
    inputPath,
    version,
    pageCount,
    pageSizes,
    ...optionalStringField("title", info.title),
    ...optionalStringField("author", info.author),
    ...optionalStringField("subject", info.subject),
    ...optionalStringField("producer", info.producer),
    ...optionalStringField("creator", info.creator),
    ...optionalStringField("creationDate", info.creationDate),
    ...optionalStringField("modificationDate", info.modificationDate),
    encrypted: info.encrypted === true,
    linearized: info.linearized === true,
    bookmarks: info.bookmarks === true,
    form: info.form === true,
    signatures: info.signatures === true,
    keywords: readStringArray(info.keywords, "keywords"),
    properties: readStringRecord(info.properties, "properties"),
    sizeBytes,
    durationMs,
  };
}

function readStringArray(value: unknown, label: string): string[] {
  if (value === null || value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value.map((entry) => {
    if (typeof entry !== "string" || !entry.trim()) {
      throw new Error(`pdfcpu info returned invalid ${label}`);
    }
    return entry.trim();
  });
}

function readStringRecord(
  value: unknown,
  label: string,
): Record<string, string> {
  if (value === null || value === undefined) {
    return {};
  }

  if (!isRecord(value)) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  const result: Record<string, string> = {};

  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      throw new Error(`pdfcpu info returned invalid ${label}`);
    }
    result[key] = entry;
  }

  return result;
}

function readPageSizes(value: unknown): { width: number; height: number }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("pdfcpu info returned no page sizes");
  }

  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error("pdfcpu info returned invalid page sizes");
    }

    const width = readPositiveNumber(entry.width, "page width");
    const height = readPositiveNumber(entry.height, "page height");
    return { width, height };
  });
}

function readRequiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value.trim();
}

function readPositiveInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value as number;
}

function readPositiveNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`pdfcpu info returned invalid ${label}`);
  }

  return value;
}

function optionalStringField<K extends string>(
  key: K,
  value: unknown,
): Partial<Record<K, string>> {
  if (typeof value !== "string" || !value.trim()) {
    return {};
  }

  return { [key]: value.trim() } as Record<K, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
