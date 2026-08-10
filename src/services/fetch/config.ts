import type { FetchProvider } from "./types.ts";

export type ExaFetchConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type FetchConfig = {
  defaultProvider?: FetchProvider;
  exa: ExaFetchConfig;
};

export const defaultExaFetchConfig: ExaFetchConfig = {
  timeoutMs: 30_000,
};

export const defaultCrawlLimit = 10;
