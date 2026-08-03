import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { TavilyConfig } from "../config.ts";
import type {
  ProviderSearchRequest,
  SearchResult,
  SearchResultItem,
} from "../types.ts";
import { readHttpUrl, validateSearchRequest } from "../validation.ts";

const TAVILY_SEARCH_URL = "https://api.tavily.com/search";

export class TavilyProvider {
  constructor(
    readonly config: TavilyConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ProviderSearchRequest): Promise<SearchResult> {
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Tavily API key is not configured");
    }

    const validated = validateSearchRequest(request);
    let response: Response;

    try {
      response = await fetchWithTimeout(
        TAVILY_SEARCH_URL,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            query: validated.query,
            max_results: validated.maxResults,
            search_depth: "basic",
            topic: "general",
            include_answer: false,
            include_raw_content: false,
            include_images: false,
            auto_parameters: false,
          }),
          signal: validated.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Tavily search request timed out");
      }

      throw new Error("Tavily search request failed");
    }

    if (!response.ok) {
      throw createTavilyStatusError(response);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Tavily search returned invalid JSON");
    }

    return {
      provider: "tavily",
      query: validated.query,
      results: readTavilyResults(payload, validated.maxResults),
    };
  }
}

function createTavilyStatusError(response: Response): Error {
  if (response.status === 429) {
    const retryAfter = readRetryAfter(response);

    return new Error(
      `Tavily search rate limited${retryAfter ? `; retry after ${retryAfter} seconds` : ""}`,
    );
  }

  if (response.status === 432 || response.status === 433) {
    return new Error("Tavily search usage limit was reached");
  }

  return new Error(`Tavily search failed with status ${response.status}`);
}

function readRetryAfter(response: Response): string | undefined {
  const value = response.headers.get("retry-after")?.trim();

  if (!value || !/^\d{1,10}$/.test(value)) {
    return undefined;
  }

  return value;
}

function readTavilyResults(
  payload: unknown,
  maxResults: number,
): SearchResultItem[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results)
  ) {
    throw new Error("Tavily search returned an invalid response");
  }

  const results: SearchResultItem[] = [];

  for (const [index, value] of payload.results.entries()) {
    const result = readTavilyResult(value, index + 1);

    if (result) {
      results.push(result);
    }

    if (results.length === maxResults) {
      break;
    }
  }

  return results;
}

function readTavilyResult(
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

  const snippet = readNonEmptyString(value, "content");
  const score =
    "score" in value &&
    typeof value.score === "number" &&
    Number.isFinite(value.score)
      ? value.score
      : undefined;

  return {
    title,
    url,
    position,
    ...(snippet ? { snippet } : {}),
    ...(score !== undefined ? { score } : {}),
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
