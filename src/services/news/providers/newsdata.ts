import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { NewsDataConfig } from "../config.ts";
import type {
  NewsArticle,
  NewsCategory,
  NewsHeadlinesResult,
  NewsSearchResult,
  ProviderNewsHeadlinesRequest,
  ProviderNewsSearchRequest,
} from "../types.ts";
import {
  validateNewsHeadlinesRequest,
  validateNewsSearchRequest,
} from "../validation.ts";

const NEWSDATA_LATEST_URL = "https://newsdata.io/api/1/latest";

const categoryMap: Record<NewsCategory, string> = {
  general: "top",
  world: "world",
  nation: "domestic",
  business: "business",
  technology: "technology",
  entertainment: "entertainment",
  sports: "sports",
  science: "science",
  health: "health",
};

type NewsDataOperation = "search" | "headlines";

export class NewsDataProvider {
  constructor(
    readonly config: NewsDataConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ProviderNewsSearchRequest): Promise<NewsSearchResult> {
    const validated = validateNewsSearchRequest(request);

    if (validated.sortBy !== undefined) {
      throw new TypeError("NewsData news search does not support sorting");
    }

    if (validated.from !== undefined || validated.to !== undefined) {
      throw new TypeError("NewsData news search does not support date ranges");
    }

    if (validated.searchFields !== undefined) {
      throw new TypeError(
        "NewsData news search does not support search fields",
      );
    }

    const url = this.createUrl();
    url.searchParams.set("q", validated.query);
    url.searchParams.set("size", String(validated.maxResults));
    setOptionalParameter(url, "language", validated.language);
    setOptionalParameter(url, "country", validated.country);

    const payload = await this.request(url, "search", validated.signal);
    const parsed = readNewsDataPayload(payload, validated.maxResults);

    return {
      operation: "search",
      provider: "newsdata",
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
    const url = this.createUrl();
    url.searchParams.set("category", categoryMap[validated.category]);
    url.searchParams.set("size", String(validated.maxResults));
    setOptionalParameter(url, "q", validated.query);
    setOptionalParameter(url, "language", validated.language);
    setOptionalParameter(url, "country", validated.country);

    const payload = await this.request(url, "headlines", validated.signal);
    const parsed = readNewsDataPayload(payload, validated.maxResults);

    return {
      operation: "headlines",
      provider: "newsdata",
      category: validated.category,
      ...(validated.query ? { query: validated.query } : {}),
      ...(parsed.totalCount !== undefined
        ? { totalCount: parsed.totalCount }
        : {}),
      articles: parsed.articles,
    };
  }

  private createUrl(): URL {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("NewsData API key is not configured");
    }

    const url = new URL(NEWSDATA_LATEST_URL);
    url.searchParams.set("apikey", apiKey);
    return url;
  }

  private async request(
    url: URL,
    operation: NewsDataOperation,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        { method: "GET", signal },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          `NewsData ${operationLabel(operation)} request timed out`,
        );
      }

      throw new Error(`NewsData ${operationLabel(operation)} request failed`);
    }

    if (!response.ok) {
      throw createStatusError(response.status, operation);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error(
        `NewsData ${operationLabel(operation)} returned invalid JSON`,
      );
    }

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("status" in payload) ||
      payload.status !== "success"
    ) {
      throw new Error(
        `NewsData rejected the ${operationLabel(operation)} request`,
      );
    }

    return payload;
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

function operationLabel(operation: NewsDataOperation): string {
  return operation === "search" ? "news search" : "headlines";
}

function createStatusError(
  status: number,
  operation: NewsDataOperation,
): Error {
  const label = operationLabel(operation);

  if (status === 400 || status === 422) {
    return new Error(`NewsData rejected the ${label} request`);
  }

  if (status === 401 || status === 403) {
    return new Error("NewsData API key is invalid");
  }

  if (status === 429) {
    return new Error(`NewsData ${label} request was rate limited`);
  }

  if (status === 500 || status === 503) {
    return new Error("NewsData service is unavailable");
  }

  return new Error(`NewsData ${label} failed with status ${status}`);
}

function readNewsDataPayload(
  payload: unknown,
  maxResults: number,
): { totalCount?: number; articles: NewsArticle[] } {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results)
  ) {
    throw new Error("NewsData returned an invalid response");
  }

  const articles: NewsArticle[] = [];

  for (const value of payload.results) {
    const article = readArticle(value, articles.length + 1);

    if (article) {
      articles.push(article);
    }

    if (articles.length === maxResults) {
      break;
    }
  }

  const totalCount =
    "totalResults" in payload &&
    typeof payload.totalResults === "number" &&
    Number.isInteger(payload.totalResults) &&
    payload.totalResults >= 0
      ? payload.totalResults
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
  const url = readHttpUrl("link" in value ? value.link : undefined);

  if (!title || !url) {
    return undefined;
  }

  const parsedUrl = new URL(url);
  const providerArticleId = readNonEmptyString(value, "article_id");
  const description = readNonEmptyString(value, "description");
  const imageUrl = readHttpUrl(
    "image_url" in value ? value.image_url : undefined,
  );
  const publishedAt = normalizeDate(readNonEmptyString(value, "pubDate"));
  const language = readNonEmptyString(value, "language")?.toLowerCase();
  const authors = readStringList(
    "creator" in value ? value.creator : undefined,
  );
  const categories = readStringList(
    "category" in value ? value.category : undefined,
  );
  const sourceId = readNonEmptyString(value, "source_id");
  const sourceName =
    readNonEmptyString(value, "source_name") ??
    sourceId ??
    parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
  const sourceUrl = readHttpUrl(
    "source_url" in value ? value.source_url : undefined,
  );

  return {
    ...(providerArticleId ? { providerArticleId } : {}),
    title,
    url,
    ...(description ? { description } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(language ? { language } : {}),
    ...(authors.length > 0 ? { authors } : {}),
    ...(categories.length > 0 ? { categories } : {}),
    source: {
      ...(sourceId ? { id: sourceId } : {}),
      name: sourceName,
      ...(sourceUrl ? { url: sourceUrl } : {}),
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

function readStringList(value: unknown): string[] {
  const candidates = Array.isArray(value) ? value : [value];

  return candidates
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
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

function normalizeDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const candidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const timestamp = Date.parse(candidate);

  return Number.isNaN(timestamp) ? value : new Date(timestamp).toISOString();
}
