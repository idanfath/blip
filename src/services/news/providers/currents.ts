import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { CurrentsConfig } from "../config.ts";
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

const CURRENTS_BASE_URL = "https://api.currentsapi.services/v2/";

const categoryMap: Partial<Record<NewsCategory, string>> = {
  general: "general",
  business: "economy_business_finance",
  technology: "science_technology",
  entertainment: "arts_culture_entertainment",
  sports: "sport",
  science: "science_technology",
  health: "health",
};

type CurrentsOperation = "search" | "headlines";

export class CurrentsProvider {
  constructor(
    readonly config: CurrentsConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async search(request: ProviderNewsSearchRequest): Promise<NewsSearchResult> {
    const validated = validateNewsSearchRequest(request);

    if (validated.sortBy !== undefined) {
      throw new TypeError("Currents news search does not support sorting");
    }

    if (validated.searchFields !== undefined) {
      throw new TypeError(
        "Currents news search does not support search fields",
      );
    }

    const url = new URL("search", CURRENTS_BASE_URL);
    url.searchParams.set("keywords", validated.query);
    url.searchParams.set("page_size", String(validated.maxResults));
    setOptionalParameter(url, "language", validated.language);
    setOptionalParameter(url, "country", validated.country);
    setOptionalParameter(url, "start_date", validated.from);
    setOptionalParameter(url, "end_date", validated.to);

    const payload = await this.request(url, "search", validated.signal);

    return {
      operation: "search",
      provider: "currents",
      query: validated.query,
      articles: readCurrentsArticles(payload, validated.maxResults),
    };
  }

  async headlines(
    request: ProviderNewsHeadlinesRequest,
  ): Promise<NewsHeadlinesResult> {
    const validated = validateNewsHeadlinesRequest(request);

    if (validated.query !== undefined) {
      throw new TypeError("Currents headlines do not support a query");
    }

    const category = categoryMap[validated.category];

    if (!category) {
      throw new TypeError(
        `Currents headlines do not support the ${validated.category} category`,
      );
    }

    const url = new URL("latest-news", CURRENTS_BASE_URL);
    url.searchParams.set("category", category);
    url.searchParams.set("page_size", String(validated.maxResults));
    setOptionalParameter(url, "language", validated.language);
    setOptionalParameter(url, "country", validated.country);

    const payload = await this.request(url, "headlines", validated.signal);

    return {
      operation: "headlines",
      provider: "currents",
      category: validated.category,
      articles: readCurrentsArticles(payload, validated.maxResults),
    };
  }

  private async request(
    url: URL,
    operation: CurrentsOperation,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("Currents API key is not configured");
    }

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "GET",
          headers: {
            authorization: `Bearer ${apiKey}`,
          },
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          `Currents ${operationLabel(operation)} request timed out`,
        );
      }

      throw new Error(`Currents ${operationLabel(operation)} request failed`);
    }

    if (!response.ok) {
      throw createStatusError(response.status, operation);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error(
        `Currents ${operationLabel(operation)} returned invalid JSON`,
      );
    }

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("status" in payload) ||
      payload.status !== "ok"
    ) {
      throw new Error(
        `Currents rejected the ${operationLabel(operation)} request`,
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

function operationLabel(operation: CurrentsOperation): string {
  return operation === "search" ? "news search" : "headlines";
}

function createStatusError(
  status: number,
  operation: CurrentsOperation,
): Error {
  const label = operationLabel(operation);

  if (status === 400 || status === 422) {
    return new Error(`Currents rejected the ${label} request`);
  }

  if (status === 401 || status === 403) {
    return new Error("Currents API key is invalid");
  }

  if (status === 429) {
    return new Error(`Currents ${label} request was rate limited`);
  }

  if (status === 500 || status === 503) {
    return new Error("Currents service is unavailable");
  }

  return new Error(`Currents ${label} failed with status ${status}`);
}

function readCurrentsArticles(
  payload: unknown,
  maxResults: number,
): NewsArticle[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("news" in payload) ||
    !Array.isArray(payload.news)
  ) {
    throw new Error("Currents returned an invalid response");
  }

  const articles: NewsArticle[] = [];

  for (const value of payload.news) {
    const article = readArticle(value, articles.length + 1);

    if (article) {
      articles.push(article);
    }

    if (articles.length === maxResults) {
      break;
    }
  }

  return articles;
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

  if (!title || !url) {
    return undefined;
  }

  const parsedUrl = new URL(url);
  const providerArticleId = readNonEmptyString(value, "id");
  const description = readNonEmptyString(value, "description");
  const imageUrl = readHttpUrl("image" in value ? value.image : undefined);
  const publishedAt = normalizeDate(readNonEmptyString(value, "published"));
  const language = readNonEmptyString(value, "language");
  const author = readNonEmptyString(value, "author");
  const categories = readStringArray(
    "category" in value ? value.category : undefined,
  );

  return {
    ...(providerArticleId ? { providerArticleId } : {}),
    title,
    url,
    ...(description ? { description } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(language ? { language } : {}),
    ...(author ? { authors: [author] } : {}),
    ...(categories.length > 0 ? { categories } : {}),
    source: {
      name: parsedUrl.hostname.toLowerCase().replace(/^www\./, ""),
      url: parsedUrl.origin,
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

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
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

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? value : new Date(timestamp).toISOString();
}
