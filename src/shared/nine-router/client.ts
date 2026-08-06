import OpenAI from "openai";

import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";

export type NineRouterClientOptions = {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  fetchFn?: FetchFunction;
};

export function createNineRouterClient(
  options: NineRouterClientOptions,
): OpenAI {
  return new OpenAI({
    apiKey: options.apiKey,
    baseURL: normalizeNineRouterBaseUrl(options.baseUrl),
    defaultHeaders: {
      "User-Agent": "Blip/1.0",
    },
    fetch: options.fetchFn ?? fetch,
    logLevel: "off",
    maxRetries: 0,
    timeout: options.timeoutMs,
  });
}

export function normalizeNineRouterBaseUrl(value: string): string {
  const normalized = value.trim();
  let url: URL;

  try {
    url = new URL(normalized);
  } catch {
    throw new TypeError("9Router base URL must be a valid HTTP or HTTPS URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TypeError("9Router base URL must use HTTP or HTTPS");
  }

  if (
    url.protocol === "http:" &&
    url.hostname !== "localhost" &&
    url.hostname !== "127.0.0.1" &&
    url.hostname !== "[::1]"
  ) {
    throw new TypeError(
      "9Router base URL must use HTTPS unless it targets localhost",
    );
  }

  if (url.username || url.password || url.search || url.hash) {
    throw new TypeError(
      "9Router base URL must not contain credentials, query parameters, or a fragment",
    );
  }

  if (/\/audio\/(?:transcriptions|speech)\/?$/.test(url.pathname)) {
    throw new TypeError(
      "9Router base URL must be the API root, not an audio operation endpoint",
    );
  }

  return url.toString().replace(/\/+$/, "");
}
