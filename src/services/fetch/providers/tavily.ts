import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { TavilyFetchConfig } from "../config.ts";
import type {
  CrawlResult,
  FetchPage,
  FetchResult,
  MapResult,
  ProviderCrawlRequest,
  ProviderFetchRequest,
  ProviderMapRequest,
} from "../types.ts";
import {
  validateCrawlRequest,
  validateFetchRequest,
  validateMapRequest,
} from "../validation.ts";

const TAVILY_EXTRACT_URL = "https://api.tavily.com/extract";
const TAVILY_CRAWL_URL = "https://api.tavily.com/crawl";
const TAVILY_MAP_URL = "https://api.tavily.com/map";

export class TavilyFetchProvider {
  constructor(
    readonly config: TavilyFetchConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async fetch(request: ProviderFetchRequest): Promise<FetchResult> {
    const validated = validateFetchRequest(request);
    const payload = await this.post(
      "fetch",
      TAVILY_EXTRACT_URL,
      {
        urls: validated.url,
        extract_depth: "advanced",
        format: "markdown",
      },
      validated.signal,
    );

    return {
      provider: "tavily",
      ...readExtractPage(payload, "fetch"),
    };
  }

  async crawl(request: ProviderCrawlRequest): Promise<CrawlResult> {
    const validated = validateCrawlRequest(request);

    if (validated.targets !== undefined) {
      throw new TypeError("crawl targets require Exa");
    }

    const rootPayload = await this.post(
      "crawl",
      TAVILY_EXTRACT_URL,
      {
        urls: validated.url,
        extract_depth: "advanced",
        format: "markdown",
      },
      validated.signal,
    );
    const root = readExtractPage(rootPayload, "crawl");
    const crawlPayload = await this.post(
      "crawl",
      TAVILY_CRAWL_URL,
      {
        url: validated.url,
        max_depth: 1,
        limit: validated.limit + 1,
        allow_external: false,
        extract_depth: "advanced",
        format: "markdown",
      },
      validated.signal,
    );

    return {
      provider: "tavily",
      root,
      pages: readCrawlPages(crawlPayload)
        .filter((page) => page.url !== root.url)
        .slice(0, validated.limit),
    };
  }

  async map(request: ProviderMapRequest): Promise<MapResult> {
    const validated = validateMapRequest(request);
    const payload = await this.post(
      "map",
      TAVILY_MAP_URL,
      {
        url: validated.url,
        max_depth: 1,
        limit: validated.limit + 1,
        allow_external: false,
      },
      validated.signal,
    );

    return {
      provider: "tavily",
      rootUrl: validated.url,
      urls: readMapUrls(payload)
        .filter((url) => url !== validated.url)
        .slice(0, validated.limit),
    };
  }

  private async post(
    operation: "fetch" | "crawl" | "map",
    url: string,
    body: object,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Tavily API key is not configured");
    }

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`Tavily ${operation} request timed out`);
      }

      throw new Error(`Tavily ${operation} request failed`);
    }

    if (!response.ok) {
      throw createStatusError(operation, response);
    }

    try {
      return await response.json();
    } catch {
      throw new Error(`Tavily ${operation} returned invalid JSON`);
    }
  }
}

function createStatusError(
  operation: "fetch" | "crawl" | "map",
  response: Response,
): Error {
  if (response.status === 429) {
    return new Error(`Tavily ${operation} rate limited`);
  }

  if (response.status === 432 || response.status === 433) {
    return new Error(`Tavily ${operation} usage limit was reached`);
  }

  return new Error(`Tavily ${operation} failed with status ${response.status}`);
}

function readExtractPage(
  payload: unknown,
  operation: "fetch" | "crawl",
): FetchPage {
  const results = readResults(payload, operation);

  if (results.length !== 1) {
    if (hasFailedResults(payload)) {
      throw new Error(`Tavily ${operation} failed for the requested URL`);
    }

    throw new Error(`Tavily ${operation} returned an invalid response`);
  }

  return readPage(results[0], operation);
}

function readCrawlPages(payload: unknown): FetchPage[] {
  return readResults(payload, "crawl").map((value) => readPage(value, "crawl"));
}

function readMapUrls(payload: unknown): string[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results)
  ) {
    throw new Error("Tavily map returned an invalid response");
  }

  return [
    ...new Set(
      payload.results
        .map(readHttpUrl)
        .filter((url): url is string => url !== undefined),
    ),
  ];
}

function readResults(
  payload: unknown,
  operation: "fetch" | "crawl",
): unknown[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results)
  ) {
    throw new Error(`Tavily ${operation} returned an invalid response`);
  }

  return payload.results;
}

function readPage(value: unknown, operation: "fetch" | "crawl"): FetchPage {
  if (typeof value !== "object" || value === null) {
    throw new Error(`Tavily ${operation} returned an invalid response`);
  }

  const url = readHttpUrl("url" in value ? value.url : undefined);
  const content =
    "raw_content" in value && typeof value.raw_content === "string"
      ? value.raw_content.trim()
      : undefined;

  if (!url || content === undefined) {
    throw new Error(`Tavily ${operation} returned an invalid response`);
  }

  return { url, content };
}

function hasFailedResults(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "failed_results" in payload &&
    Array.isArray(payload.failed_results) &&
    payload.failed_results.length > 0
  );
}

function readHttpUrl(value: unknown): string | undefined {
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
