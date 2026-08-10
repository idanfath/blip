import {
  exaSearchCategories,
  exaSearchTypes,
  type ExaSearchCategory,
  type ExaSearchType,
  type ProviderSearchRequest,
} from "./types.ts";

export type ValidatedSearchRequest = {
  query: string;
  maxResults: number;
  signal?: AbortSignal;
};

export type ValidatedExaSearchOptions = {
  searchType: ExaSearchType;
  category?: ExaSearchCategory;
  country?: string;
};

export function validateSearchRequest(
  request: ProviderSearchRequest,
): ValidatedSearchRequest {
  const query = request.query.trim();

  if (!query) {
    throw new TypeError("search query must not be empty");
  }

  const maxResults = request.maxResults ?? 5;

  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 20) {
    throw new TypeError("search result limit must be an integer from 1 to 20");
  }

  return {
    query,
    maxResults,
    signal: request.signal,
  };
}

export function validateExaSearchOptions(options: {
  searchType?: ExaSearchType;
  category?: ExaSearchCategory;
  country?: string;
}): ValidatedExaSearchOptions {
  const searchType = options.searchType ?? "auto";

  if (!(exaSearchTypes as readonly unknown[]).includes(searchType)) {
    throw new TypeError("Exa search type is invalid");
  }

  if (
    options.category !== undefined &&
    !(exaSearchCategories as readonly unknown[]).includes(options.category)
  ) {
    throw new TypeError("Exa search category is invalid");
  }

  const country = options.country?.trim().toUpperCase();

  if (country !== undefined && !/^[A-Z]{2}$/.test(country)) {
    throw new TypeError("Exa search country must be a two-letter code");
  }

  return {
    searchType,
    ...(options.category ? { category: options.category } : {}),
    ...(country ? { country } : {}),
  };
}

export function readHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);

    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname ||
      url.username !== "" ||
      url.password !== ""
    ) {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}
