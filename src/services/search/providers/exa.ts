import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { ExaConfig } from "../config.ts";
import {
  exaSearchCategories,
  exaSearchTypes,
  type ExaSearchCategory,
  type ExaSearchRequest,
  type ExaSearchType,
  type SearchResult,
  type SearchResultItem,
} from "../types.ts";
import { readHttpUrl, validateSearchRequest } from "../validation.ts";

const EXA_SEARCH_URL = "https://api.exa.ai/search";

export class ExaProvider {
  constructor(
    readonly config: ExaConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ExaSearchRequest): Promise<SearchResult> {
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Exa API key is not configured");
    }

    const validated = validateSearchRequest(request);
    const searchType = validateSearchType(request.searchType);
    const category = validateCategory(request.category);
    const country = validateCountry(request.country);
    let response: Response;

    try {
      response = await fetchWithTimeout(
        EXA_SEARCH_URL,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
          },
          body: JSON.stringify({
            query: validated.query,
            type: searchType,
            numResults: validated.maxResults,
            ...(category ? { category: toExaCategory(category) } : {}),
            ...(country ? { userLocation: country } : {}),
            contents: { highlights: true },
          }),
          signal: validated.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Exa search request timed out");
      }

      throw new Error("Exa search request failed");
    }

    if (!response.ok) {
      throw new Error(`Exa search failed with status ${response.status}`);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Exa search returned invalid JSON");
    }

    return {
      provider: "exa",
      query: validated.query,
      results: readExaResults(payload, validated.maxResults),
    };
  }
}

function readExaResults(
  payload: unknown,
  maxResults: number,
): SearchResultItem[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results)
  ) {
    throw new Error("Exa search returned an invalid response");
  }

  const results: SearchResultItem[] = [];

  for (const [index, value] of payload.results.entries()) {
    const result = readExaResult(value, index + 1);

    if (result) {
      results.push(result);
    }

    if (results.length === maxResults) {
      break;
    }
  }

  return results;
}

function readExaResult(
  value: unknown,
  position: number,
): SearchResultItem | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const title = readNonEmptyString(value, "title");
  const url = readHttpUrl("url" in value ? value.url : undefined);

  if (!title || !url) {
    return undefined;
  }

  const snippet = readHighlights(value);
  const publishedText = readNonEmptyString(value, "publishedDate");

  return {
    title,
    url,
    position,
    ...(snippet ? { snippet } : {}),
    ...(publishedText ? { publishedText } : {}),
  };
}

function readHighlights(value: object): string | undefined {
  if (!("highlights" in value) || !Array.isArray(value.highlights)) {
    return undefined;
  }

  const highlights = value.highlights
    .filter((highlight): highlight is string => typeof highlight === "string")
    .map((highlight) => highlight.trim())
    .filter(Boolean);

  return highlights.length > 0 ? highlights.join("\n\n") : undefined;
}

function readNonEmptyString(value: object, key: string): string | undefined {
  if (!(key in value)) {
    return undefined;
  }

  const candidate = (value as Record<string, unknown>)[key];

  if (typeof candidate !== "string") {
    return undefined;
  }

  const normalized = candidate.trim();
  return normalized || undefined;
}

function validateSearchType(value: unknown): ExaSearchType {
  if (value === undefined) {
    return "auto";
  }

  if (!(exaSearchTypes as readonly unknown[]).includes(value)) {
    throw new TypeError("Exa search type is invalid");
  }

  return value as ExaSearchType;
}

function validateCategory(value: unknown): ExaSearchCategory | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!(exaSearchCategories as readonly unknown[]).includes(value)) {
    throw new TypeError("Exa search category is invalid");
  }

  return value as ExaSearchCategory;
}

function validateCountry(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim().toUpperCase();

  if (!/^[A-Z]{2}$/.test(normalized)) {
    throw new TypeError("Exa search country must be a two-letter code");
  }

  return normalized;
}

function toExaCategory(category: ExaSearchCategory): string {
  return category.replaceAll("-", " ");
}
