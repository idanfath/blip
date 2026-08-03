import type { ProviderSearchRequest } from "./types.ts";

export type ValidatedSearchRequest = {
  query: string;
  maxResults: number;
  signal?: AbortSignal;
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
