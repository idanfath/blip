import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { ExaFetchConfig } from "../config.ts";
import type {
  CrawlResult,
  FetchPage,
  FetchResult,
  ProviderCrawlRequest,
  ProviderFetchRequest,
} from "../types.ts";
import { validateCrawlRequest, validateFetchRequest } from "../validation.ts";

const EXA_CONTENTS_URL = "https://api.exa.ai/contents";

type ContentsOptions = {
  subpages?: number;
  targets?: string[];
};

export class ExaFetchProvider {
  constructor(
    readonly config: ExaFetchConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async fetch(request: ProviderFetchRequest): Promise<FetchResult> {
    const validated = validateFetchRequest(request);
    const payload = await this.getContents(
      "fetch",
      validated.url,
      validated.signal,
    );
    const result = readSingleResult(payload, "fetch");

    return {
      provider: "exa",
      ...readPage(result, "fetch"),
    };
  }

  async crawl(request: ProviderCrawlRequest): Promise<CrawlResult> {
    const validated = validateCrawlRequest(request);
    const payload = await this.getContents(
      "crawl",
      validated.url,
      validated.signal,
      {
        subpages: validated.limit,
        targets: validated.targets,
      },
    );
    const result = readSingleResult(payload, "crawl");

    return {
      provider: "exa",
      root: readPage(result, "crawl"),
      pages: readSubpages(result),
    };
  }

  private async getContents(
    operation: "fetch" | "crawl",
    url: string,
    signal?: AbortSignal,
    options: ContentsOptions = {},
  ): Promise<unknown> {
    const apiKey = this.config.apiKey;

    if (!apiKey) {
      throw new Error("Exa API key is not configured");
    }

    let response: Response;

    try {
      response = await fetchWithTimeout(
        EXA_CONTENTS_URL,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
          },
          body: JSON.stringify({
            urls: [url],
            text: { verbosity: "full" },
            maxAgeHours: 0,
            ...(options.subpages === undefined
              ? {}
              : { subpages: options.subpages }),
            ...(options.targets === undefined
              ? {}
              : { subpageTarget: options.targets }),
          }),
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`Exa ${operation} request timed out`);
      }

      throw new Error(`Exa ${operation} request failed`);
    }

    if (!response.ok) {
      throw new Error(`Exa ${operation} failed with status ${response.status}`);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error(`Exa ${operation} returned invalid JSON`);
    }

    throwStatusFailure(payload, operation);
    return payload;
  }
}

function throwStatusFailure(
  payload: unknown,
  operation: "fetch" | "crawl",
): void {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("statuses" in payload) ||
    !Array.isArray(payload.statuses)
  ) {
    return;
  }

  for (const value of payload.statuses) {
    if (
      typeof value !== "object" ||
      value === null ||
      !("status" in value) ||
      value.status !== "error"
    ) {
      continue;
    }

    const error = "error" in value ? value.error : undefined;
    const tag = readErrorTag(error);
    const httpStatusCode = readErrorStatus(error);
    const detail = [tag, httpStatusCode ? String(httpStatusCode) : undefined]
      .filter(Boolean)
      .join(" / ");

    throw new Error(
      detail
        ? `Exa ${operation} failed: ${detail}`
        : `Exa ${operation} failed for the requested URL`,
    );
  }
}

function readSingleResult(
  payload: unknown,
  operation: "fetch" | "crawl",
): object {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("results" in payload) ||
    !Array.isArray(payload.results) ||
    payload.results.length !== 1
  ) {
    throw new Error(`Exa ${operation} returned an invalid response`);
  }

  const result = payload.results[0];

  if (typeof result !== "object" || result === null) {
    throw new Error(`Exa ${operation} returned an invalid response`);
  }

  return result;
}

function readPage(value: object, operation: "fetch" | "crawl"): FetchPage {
  const url = readHttpUrl("url" in value ? value.url : undefined);
  const title = readNonEmptyString(value, "title");
  const content =
    "text" in value && typeof value.text === "string"
      ? value.text.trim()
      : undefined;

  if (!url || content === undefined) {
    throw new Error(`Exa ${operation} returned an invalid response`);
  }

  return {
    url,
    ...(title ? { title } : {}),
    content,
  };
}

function readSubpages(value: object): FetchPage[] {
  if (!("subpages" in value) || value.subpages === undefined) {
    return [];
  }

  if (!Array.isArray(value.subpages)) {
    throw new Error("Exa crawl returned an invalid response");
  }

  return value.subpages.map((subpage) => {
    if (typeof subpage !== "object" || subpage === null) {
      throw new Error("Exa crawl returned an invalid response");
    }

    return readPage(subpage, "crawl");
  });
}

function readErrorTag(value: unknown): string | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    !("tag" in value) ||
    typeof value.tag !== "string"
  ) {
    return undefined;
  }

  const tag = value.tag.trim();
  return /^[A-Z0-9_]+$/.test(tag) ? tag : undefined;
}

function readErrorStatus(value: unknown): number | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    !("httpStatusCode" in value) ||
    typeof value.httpStatusCode !== "number" ||
    !Number.isInteger(value.httpStatusCode)
  ) {
    return undefined;
  }

  return value.httpStatusCode;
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

function readNonEmptyString(value: object, key: string): string | undefined {
  if (!(key in value)) {
    return undefined;
  }

  const candidate = (value as Record<string, unknown>)[key];

  if (typeof candidate !== "string") {
    return undefined;
  }

  const normalized = candidate.replace(/\s+/g, " ").trim();
  return normalized || undefined;
}
