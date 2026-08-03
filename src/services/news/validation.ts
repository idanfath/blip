import {
  newsCategories,
  type NewsCategory,
  type NewsSortBy,
  type ProviderNewsHeadlinesRequest,
  type ProviderNewsSearchRequest,
} from "./types.ts";

const categories = new Set<NewsCategory>(newsCategories);

export function validateNewsSearchRequest(request: ProviderNewsSearchRequest) {
  return {
    query: readQuery(request.query, "news search query"),
    maxResults: readMaxResults(request.maxResults),
    language: readCode(request.language, "news language"),
    country: readCode(request.country, "news country"),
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

function readCode(
  value: string | undefined,
  name: string,
): string | undefined {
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
