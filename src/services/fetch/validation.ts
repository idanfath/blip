import type {
  ProviderCrawlRequest,
  ProviderFetchRequest,
  ProviderMapRequest,
} from "./types.ts";

export type ValidatedFetchRequest = {
  url: string;
  signal?: AbortSignal;
};

export type ValidatedCrawlRequest = ValidatedFetchRequest & {
  limit: number;
  targets?: string[];
};

export type ValidatedMapRequest = ValidatedFetchRequest & {
  limit: number;
};

export function validateFetchRequest(
  request: ProviderFetchRequest,
): ValidatedFetchRequest {
  return {
    url: validateHttpUrl(request.url),
    signal: request.signal,
  };
}

export function validateCrawlRequest(
  request: ProviderCrawlRequest,
): ValidatedCrawlRequest {
  const validated = validateFetchRequest(request);
  const targets = validateTargets(request.targets);

  return {
    ...validated,
    limit: validateLimit(request.limit, "crawl"),
    ...(targets ? { targets } : {}),
  };
}

export function validateMapRequest(
  request: ProviderMapRequest,
): ValidatedMapRequest {
  return {
    ...validateFetchRequest(request),
    limit: validateLimit(request.limit, "map"),
  };
}

export function validateMaxCharacters(
  value: number | undefined,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError("max characters must be a positive integer");
  }

  return value;
}

function validateLimit(value: number, operation: "crawl" | "map"): number {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new TypeError(`${operation} limit must be an integer from 1 to 100`);
  }

  return value;
}

function validateHttpUrl(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("fetch URL must not be empty");
  }

  try {
    const url = new URL(normalized);

    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname ||
      url.username !== "" ||
      url.password !== ""
    ) {
      throw new TypeError(
        "fetch URL must be an HTTP or HTTPS URL without credentials",
      );
    }

    return url.toString();
  } catch (error) {
    if (error instanceof TypeError && error.message.startsWith("fetch URL")) {
      throw error;
    }

    throw new TypeError("fetch URL must be a valid HTTP or HTTPS URL");
  }
}

function validateTargets(values: string[] | undefined): string[] | undefined {
  if (values === undefined) {
    return undefined;
  }

  const targets = [
    ...new Set(values.map((value) => value.trim()).filter(Boolean)),
  ];

  if (targets.length === 0) {
    throw new TypeError("crawl targets must not be empty");
  }

  return targets;
}
