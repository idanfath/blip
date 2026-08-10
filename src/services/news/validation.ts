import {
  newsCategories,
  newsSearchFields,
  type NewsCategory,
  type NewsSearchField,
  type NewsSortBy,
  type ProviderNewsHeadlinesRequest,
  type ProviderNewsSearchRequest,
} from "./types.ts";

const categories = new Set<NewsCategory>(newsCategories);
const searchFields = new Set<NewsSearchField>(newsSearchFields);
const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
const isoTimestampPattern =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

type NewsDateBoundary = "start" | "end";

export function validateNewsSearchRequest(request: ProviderNewsSearchRequest) {
  const from = readOptionalNewsDate(request.from, "from", "start");
  const to = readOptionalNewsDate(request.to, "to", "end");

  if (
    from !== undefined &&
    to !== undefined &&
    Date.parse(from) > Date.parse(to)
  ) {
    throw new TypeError("news from date must not be later than news to date");
  }

  return {
    query: readQuery(request.query, "news search query"),
    maxResults: readMaxResults(request.maxResults),
    language: readCode(request.language, "news language"),
    country: readCode(request.country, "news country"),
    from,
    to,
    searchFields: readSearchFields(request.searchFields),
    sortBy: readSortBy(request.sortBy),
    signal: request.signal,
  };
}

export function validateNewsHeadlinesRequest(
  request: ProviderNewsHeadlinesRequest,
) {
  return {
    category: readCategory(request.category),
    query:
      request.query === undefined
        ? undefined
        : readQuery(request.query, "headlines query"),
    maxResults: readMaxResults(request.maxResults),
    language: readCode(request.language, "news language"),
    country: readCode(request.country, "news country"),
    signal: request.signal,
  };
}

export function normalizeNewsDate(
  value: string,
  boundary: NewsDateBoundary,
): string {
  const normalized = value.trim();

  if (dateOnlyPattern.test(normalized)) {
    const suffix = boundary === "start" ? "T00:00:00.000Z" : "T23:59:59.999Z";
    const timestamp = Date.parse(`${normalized}${suffix}`);

    if (
      Number.isNaN(timestamp) ||
      new Date(timestamp).toISOString().slice(0, 10) !== normalized
    ) {
      throw new TypeError("invalid news date");
    }

    return new Date(timestamp).toISOString();
  }

  const match = isoTimestampPattern.exec(normalized);

  if (!match || !isValidDate(match[1] ?? "")) {
    throw new TypeError("invalid news date");
  }

  const timestamp = Date.parse(normalized);

  if (Number.isNaN(timestamp)) {
    throw new TypeError("invalid news date");
  }

  return new Date(timestamp).toISOString();
}

function readOptionalNewsDate(
  value: string | undefined,
  name: "from" | "to",
  boundary: NewsDateBoundary,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  try {
    return normalizeNewsDate(value, boundary);
  } catch {
    throw new TypeError(
      `news ${name} must be YYYY-MM-DD or an ISO 8601 timestamp`,
    );
  }
}

function isValidDate(value: string): boolean {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value
  );
}

function readSearchFields(
  values: readonly NewsSearchField[] | undefined,
): NewsSearchField[] | undefined {
  if (values === undefined) {
    return undefined;
  }

  if (values.length === 0) {
    throw new TypeError("news searchFields must not be empty");
  }

  const normalized: NewsSearchField[] = [];

  for (const value of values) {
    const field = value.trim().toLowerCase();

    if (!searchFields.has(field as NewsSearchField)) {
      throw new TypeError(
        `news searchFields must contain only: ${newsSearchFields.join(", ")}`,
      );
    }

    if (!normalized.includes(field as NewsSearchField)) {
      normalized.push(field as NewsSearchField);
    }
  }

  return normalized;
}

function readQuery(value: string, name: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError(`${name} must not be empty`);
  }

  if (normalized.length > 200) {
    throw new TypeError(`${name} must not exceed 200 characters`);
  }

  return normalized;
}

function readMaxResults(value: number | undefined): number {
  if (value === undefined) {
    return 10;
  }

  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new TypeError("news maxResults must be an integer from 1 to 100");
  }

  return value;
}

function readCode(value: string | undefined, name: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new TypeError(`${name} must be a two-letter code`);
  }

  return normalized;
}

function readSortBy(value: NewsSortBy | undefined): NewsSortBy | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value !== "publishedAt" && value !== "relevance") {
    throw new TypeError("news sortBy must be publishedAt or relevance");
  }

  return value;
}

function readCategory(value: NewsCategory | undefined): NewsCategory {
  if (value === undefined) {
    return "general";
  }

  if (!categories.has(value)) {
    throw new TypeError(`unknown news category: ${value}`);
  }

  return value;
}
