import type { FetchProvider } from "./types.ts";

export type ExaFetchConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type TavilyFetchConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type FetchConfig = {
  defaultProvider?: FetchProvider;
  cacheTtlMs: number;
  exa: ExaFetchConfig;
  tavily: TavilyFetchConfig;
};

export const defaultExaFetchConfig: ExaFetchConfig = {
  timeoutMs: 30_000,
};

export const defaultTavilyFetchConfig: TavilyFetchConfig = {
  timeoutMs: 30_000,
};

export const defaultFetchCacheTtlMs = 60 * 60 * 1000;
export const defaultCrawlLimit = 10;
export const defaultMapLimit = 10;
