import type {
  ParsedBoundingBox,
  ParsedItem,
  ParsedItemType,
  ParsedTableCell,
} from "../types.ts";
import {
  isRecord,
  readFiniteNumber,
  readOptionalString,
  readPositiveInteger,
  readPositiveNumber,
  readUnitNumber,
} from "./llamaparse-readers.ts";

const knownItemTypes = new Set<ParsedItemType>([
  "code",
  "footer",
  "header",
  "heading",
  "image",
  "link",
  "list",
  "table",
  "text",
]);

export function readParsedItems(values: unknown[], depth = 0): ParsedItem[] {
  return values
    .map((item) => readParsedItem(item, depth))
    .filter((item): item is ParsedItem => item !== undefined);
}

function readParsedItem(value: unknown, depth: number): ParsedItem | undefined {
  if (!isRecord(value) || depth > 8) {
    return undefined;
  }

  const sourceType = readOptionalString(value.type);
  const type =
    sourceType && knownItemTypes.has(sourceType as ParsedItemType)
      ? (sourceType as ParsedItemType)
      : "unknown";
  const text = readOptionalString(value.value, true);
  const markdown = readOptionalString(value.md, true);
  const boundingBoxes = readBoundingBoxes(value.bbox);
  const nestedItems = Array.isArray(value.items)
    ? readParsedItems(value.items, depth + 1)
    : undefined;
  const headingLevel = readPositiveInteger(value.level);
  const ordered =
    typeof value.ordered === "boolean" ? value.ordered : undefined;
  const url = readOptionalString(value.url);
  const caption = readOptionalString(value.caption, true);
  const rows = readRows(value.rows);
  const html = readOptionalString(value.html, true);
  const csv = readOptionalString(value.csv, true);

  return {
    type,
    ...(type === "unknown" && sourceType ? { sourceType } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(markdown !== undefined ? { markdown } : {}),
    ...(boundingBoxes ? { boundingBoxes } : {}),
    ...(nestedItems && nestedItems.length > 0 ? { items: nestedItems } : {}),
    ...(headingLevel !== undefined ? { headingLevel } : {}),
    ...(ordered !== undefined ? { ordered } : {}),
    ...(url !== undefined ? { url } : {}),
    ...(caption !== undefined ? { caption } : {}),
    ...(rows ? { rows } : {}),
    ...(html !== undefined ? { html } : {}),
    ...(csv !== undefined ? { csv } : {}),
  };
}

function readBoundingBoxes(value: unknown): ParsedBoundingBox[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const boxes = value.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const x = readFiniteNumber(entry.x);
    const y = readFiniteNumber(entry.y);
    const width = readPositiveNumber(entry.w);
    const height = readPositiveNumber(entry.h);

    if (
      x === undefined ||
      y === undefined ||
      width === undefined ||
      height === undefined
    ) {
      return [];
    }

    const confidence = readUnitNumber(entry.confidence);
    const rotation = readFiniteNumber(entry.r);
    const label = readOptionalString(entry.label);

    return [
      {
        x,
        y,
        width,
        height,
        ...(confidence !== undefined ? { confidence } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
        ...(label !== undefined ? { label } : {}),
      },
    ];
  });

  return boxes.length > 0 ? boxes : undefined;
}

function readRows(value: unknown): ParsedTableCell[][] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const rows: ParsedTableCell[][] = [];

  for (const row of value) {
    if (!Array.isArray(row)) {
      return undefined;
    }

    const cells: ParsedTableCell[] = [];
    for (const cell of row) {
      if (
        cell === null ||
        typeof cell === "string" ||
        typeof cell === "number"
      ) {
        cells.push(cell);
      } else {
        return undefined;
      }
    }
    rows.push(cells);
  }

  return rows;
}
