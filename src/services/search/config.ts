import type { SearchProvider } from "./types.ts";

export type SerperConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type TavilyConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type ExaConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type SearchConfig = {
  defaultProvider?: SearchProvider;
  cacheTtlMs: number;
  serper: SerperConfig;
  tavily: TavilyConfig;
  exa: ExaConfig;
};

export const defaultSerperConfig: SerperConfig = {
  timeoutMs: 30_000,
};

export const defaultTavilyConfig: TavilyConfig = {
  timeoutMs: 30_000,
};

export const defaultExaConfig: ExaConfig = {
  timeoutMs: 30_000,
};

export const defaultSearchCacheTtlMs = 5 * 60_000;
