import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { SerperConfig } from "../config.ts";
import type {
  ProviderSearchRequest,
  SearchResult,
  SearchResultItem,
} from "../types.ts";
import { readHttpUrl, validateSearchRequest } from "../validation.ts";

const SERPER_SEARCH_URL = "https://google.serper.dev/search";

export class SerperProvider {
  constructor(
    readonly config: SerperConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ProviderSearchRequest): Promise<SearchResult> {
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Serper API key is not configured");
    }

    const validated = validateSearchRequest(request);
    let response: Response;

    try {
      response = await fetchWithTimeout(
        SERPER_SEARCH_URL,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "X-API-KEY": apiKey,
          },
          body: JSON.stringify({
            q: validated.query,
            num: validated.maxResults,
          }),
          signal: validated.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Serper search request timed out");
      }

      throw new Error("Serper search request failed");
    }

    if (!response.ok) {
      throw new Error(`Serper search failed with status ${response.status}`);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Serper search returned invalid JSON");
    }

    return {
      provider: "serper",
      query: validated.query,
      results: readOrganicResults(payload, validated.maxResults),
    };
  }
}

function readOrganicResults(
  payload: unknown,
  maxResults: number,
): SearchResultItem[] {
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Serper search returned an invalid response");
  }

  if (!("organic" in payload)) {
    return [];
  }

  if (!Array.isArray(payload.organic)) {
    throw new Error("Serper search returned an invalid response");
  }

  const results: SearchResultItem[] = [];

  for (const [index, value] of payload.organic.entries()) {
    const result = readOrganicResult(value, index + 1);

    if (result) {
      results.push(result);
    }

    if (results.length === maxResults) {
      break;
    }
  }

  return results;
}

function readOrganicResult(
  value: unknown,
  fallbackPosition: number,
): SearchResultItem | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const title = readNonEmptyString(value, "title");
  const url = readHttpUrl("link" in value ? value.link : undefined);

  if (!title || !url) {
    return undefined;
  }

  const position =
    "position" in value &&
    typeof value.position === "number" &&
    Number.isInteger(value.position) &&
    value.position > 0
      ? value.position
      : fallbackPosition;
  const snippet = readNonEmptyString(value, "snippet");
  const publishedText = readNonEmptyString(value, "date");

  return {
    title,
    url,
    position,
    ...(snippet ? { snippet } : {}),
    ...(publishedText ? { publishedText } : {}),
  };
}

function readNonEmptyString(
  value: object,
  key: string,
): string | undefined {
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
