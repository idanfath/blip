import {
  llamaParseTiers,
  type LlamaParseDocument,
  type LlamaParseTier,
  type ParsedImageAsset,
  type ParsedPage,
} from "../types.ts";
import { readParsedItems } from "./llamaparse-items.ts";
import {
  isRecord,
  readFiniteNumber,
  readOptionalString,
  readPositiveNumber,
  readRecord,
  readUnitNumber,
} from "./llamaparse-readers.ts";

export function normalizeParseResult(
  payload: Record<string, unknown>,
  inputPath: string,
  jobId: string,
  requestedTier: LlamaParseTier,
  requestedVersion: string,
  images: ParsedImageAsset[] | undefined,
  durationMs: number,
): LlamaParseDocument {
  const job = readRecord(payload, "job", "LlamaParse parse result");
  const tier = readOptionalString(job.tier);
  const version = readOptionalString(job.version);
  const pages = new Map<number, ParsedPage>();

  readMarkdownPages(payload.markdown, pages);
  readTextPages(payload.text, pages);
  readStructuredPages(payload.items, pages);
  readMetadataPages(payload.metadata, pages);

  const normalizedPages = [...pages.values()].sort(
    (left, right) => left.pageNumber - right.pageNumber,
  );

  if (normalizedPages.length === 0) {
    throw new Error("LlamaParse completed without parsed pages");
  }

  return {
    provider: "llamaparse",
    inputPath,
    jobId,
    tier: isLlamaParseTier(tier) ? tier : requestedTier,
    version: version ?? requestedVersion,
    pages: normalizedPages,
    markdown: normalizedPages
      .map((page) => page.markdown)
      .filter((value): value is string => value !== undefined)
      .join("\n\n"),
    text: normalizedPages
      .map((page) => page.text)
      .filter((value): value is string => value !== undefined)
      .join("\n\n"),
    ...(images !== undefined ? { images } : {}),
    durationMs,
  };
}

function readMarkdownPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);

    if (entry.success === false) {
      page.error ??= "markdown parsing failed";
      continue;
    }

    const markdown = readOptionalString(entry.markdown);
    if (markdown !== undefined) {
      page.markdown = markdown;
    }
  }
}

function readTextPages(value: unknown, pages: Map<number, ParsedPage>): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);
    const text = readOptionalString(entry.text, true);

    if (text !== undefined) {
      page.text = text;
    }
  }
}

function readStructuredPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);

    if (entry.success === false) {
      page.error ??= "structured parsing failed";
      continue;
    }

    const width = readPositiveNumber(entry.page_width);
    const height = readPositiveNumber(entry.page_height);

    if (width !== undefined) {
      page.width = width;
    }
    if (height !== undefined) {
      page.height = height;
    }
    if (Array.isArray(entry.items)) {
      page.items = readParsedItems(entry.items);
    }
  }
}

function readMetadataPages(
  value: unknown,
  pages: Map<number, ParsedPage>,
): void {
  const entries = readResultPages(value);

  for (const entry of entries) {
    const pageNumber = readPageNumber(entry);
    const page = getPage(pages, pageNumber);
    const printedPageNumber = readOptionalString(entry.printed_page_number);
    const confidence = readUnitNumber(entry.confidence);
    const orientation = readFiniteNumber(entry.original_orientation_angle);

    if (printedPageNumber !== undefined) {
      page.printedPageNumber = printedPageNumber;
    }
    if (confidence !== undefined) {
      page.confidence = confidence;
    }
    if (orientation !== undefined) {
      page.originalOrientationDegrees = orientation;
    }
  }
}

function readResultPages(value: unknown): Record<string, unknown>[] {
  if (!isRecord(value) || !Array.isArray(value.pages)) {
    return [];
  }

  return value.pages.filter(isRecord);
}

function readPageNumber(value: Record<string, unknown>): number {
  const pageNumber = value.page_number;

  if (!Number.isSafeInteger(pageNumber) || (pageNumber as number) < 1) {
    throw new Error("LlamaParse returned an invalid page number");
  }

  return pageNumber as number;
}

function getPage(
  pages: Map<number, ParsedPage>,
  pageNumber: number,
): ParsedPage {
  const existing = pages.get(pageNumber);

  if (existing) {
    return existing;
  }

  const page: ParsedPage = { pageNumber };
  pages.set(pageNumber, page);
  return page;
}

function isLlamaParseTier(value: string | undefined): value is LlamaParseTier {
  return (
    value !== undefined && llamaParseTiers.includes(value as LlamaParseTier)
  );
}
