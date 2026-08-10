import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { GNewsConfig } from "../config.ts";
import type {
  NewsArticle,
  NewsHeadlinesResult,
  NewsSearchResult,
  ProviderNewsHeadlinesRequest,
  ProviderNewsSearchRequest,
} from "../types.ts";
import {
  validateNewsHeadlinesRequest,
  validateNewsSearchRequest,
} from "../validation.ts";

const GNEWS_BASE_URL = "https://gnews.io/api/v4/";

type GNewsOperation = "search" | "headlines";

export class GNewsProvider {
  constructor(
    readonly config: GNewsConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ProviderNewsSearchRequest): Promise<NewsSearchResult> {
    const validated = validateNewsSearchRequest(request);
    const url = new URL("search", GNEWS_BASE_URL);
    url.searchParams.set("q", validated.query);
    url.searchParams.set("max", String(validated.maxResults));
    url.searchParams.set("sortby", validated.sortBy ?? "publishedAt");
    setOptionalParameter(url, "lang", validated.language);
    setOptionalParameter(url, "country", validated.country);
    setOptionalParameter(url, "from", validated.from);
    setOptionalParameter(url, "to", validated.to);
    setOptionalParameter(url, "in", validated.searchFields?.join(","));

    const payload = await this.request(url, "search", validated.signal);
    const parsed = readGNewsPayload(payload, validated.maxResults);

    return {
      operation: "search",
      provider: "gnews",
      query: validated.query,
      ...(parsed.totalCount !== undefined
        ? { totalCount: parsed.totalCount }
        : {}),
      articles: parsed.articles,
    };
  }

  async headlines(
    request: ProviderNewsHeadlinesRequest,
  ): Promise<NewsHeadlinesResult> {
    const validated = validateNewsHeadlinesRequest(request);
    const url = new URL("top-headlines", GNEWS_BASE_URL);
    url.searchParams.set("category", validated.category);
    url.searchParams.set("max", String(validated.maxResults));
    setOptionalParameter(url, "lang", validated.language);
    setOptionalParameter(url, "country", validated.country);
    setOptionalParameter(url, "q", validated.query);

    const payload = await this.request(url, "headlines", validated.signal);
    const parsed = readGNewsPayload(payload, validated.maxResults);

    return {
      operation: "headlines",
      provider: "gnews",
      category: validated.category,
      ...(validated.query ? { query: validated.query } : {}),
      ...(parsed.totalCount !== undefined
        ? { totalCount: parsed.totalCount }
        : {}),
      articles: parsed.articles,
    };
  }

  private async request(
    url: URL,
    operation: GNewsOperation,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("GNews API key is not configured");
    }

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "GET",
          headers: {
            "X-Api-Key": apiKey,
          },
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`GNews ${operationLabel(operation)} request timed out`);
      }

      throw new Error(`GNews ${operationLabel(operation)} request failed`);
    }

    if (!response.ok) {
      throw createStatusError(response.status, operation);
    }

    try {
      return await response.json();
    } catch {
      throw new Error(
        `GNews ${operationLabel(operation)} returned invalid JSON`,
      );
    }
  }
}

function setOptionalParameter(
  url: URL,
  name: string,
  value: string | undefined,
): void {
  if (value !== undefined) {
    url.searchParams.set(name, value);
  }
}

function operationLabel(operation: GNewsOperation): string {
  return operation === "search" ? "news search" : "headlines";
}

function createStatusError(status: number, operation: GNewsOperation): Error {
  const label = operationLabel(operation);

  if (status === 400) {
    return new Error(`GNews rejected the ${label} request`);
  }

  if (status === 401) {
    return new Error("GNews API key is invalid");
  }

  if (status === 403) {
    return new Error("GNews daily quota was reached");
  }

  if (status === 429) {
    return new Error(`GNews ${label} request was rate limited`);
  }

  if (status === 500 || status === 503) {
    return new Error("GNews service is unavailable");
  }

  return new Error(`GNews ${label} failed with status ${status}`);
}

function readGNewsPayload(
  payload: unknown,
  maxResults: number,
): { totalCount?: number; articles: NewsArticle[] } {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("articles" in payload) ||
    !Array.isArray(payload.articles)
  ) {
    throw new Error("GNews returned an invalid response");
  }

  const articles: NewsArticle[] = [];

  for (const [index, value] of payload.articles.entries()) {
    const article = readArticle(value, index + 1);

    if (article) {
      articles.push(article);
    }

    if (articles.length === maxResults) {
      break;
    }
  }

  const totalCount =
    "totalArticles" in payload &&
    typeof payload.totalArticles === "number" &&
    Number.isInteger(payload.totalArticles) &&
    payload.totalArticles >= 0
      ? payload.totalArticles
      : undefined;

  return {
    ...(totalCount !== undefined ? { totalCount } : {}),
    articles,
  };
}

function readArticle(
  value: unknown,
  position: number,
): NewsArticle | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const title = readNonEmptyString(value, "title");
  const url = readHttpUrl("url" in value ? value.url : undefined);
  const sourceValue = "source" in value ? value.source : undefined;

  if (
    !title ||
    !url ||
    typeof sourceValue !== "object" ||
    sourceValue === null
  ) {
    return undefined;
  }

  const sourceName = readNonEmptyString(sourceValue, "name");

  if (!sourceName) {
    return undefined;
  }

  const providerArticleId = readNonEmptyString(value, "id");
  const description = readNonEmptyString(value, "description");
  const imageUrl = readHttpUrl("image" in value ? value.image : undefined);
  const publishedAt = readNonEmptyString(value, "publishedAt");
  const language = readNonEmptyString(value, "lang");
  const sourceId = readNonEmptyString(sourceValue, "id");
  const sourceUrl = readHttpUrl(
    "url" in sourceValue ? sourceValue.url : undefined,
  );
  const countryCode = readNonEmptyString(sourceValue, "country");

  return {
    ...(providerArticleId ? { providerArticleId } : {}),
    title,
    url,
    ...(description ? { description } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(language ? { language } : {}),
    source: {
      ...(sourceId ? { id: sourceId } : {}),
      name: sourceName,
      ...(sourceUrl ? { url: sourceUrl } : {}),
      ...(countryCode ? { countryCode } : {}),
    },
    position,
  };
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

function readHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}
