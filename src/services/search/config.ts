import type { SearchProvider } from "./types.ts";

export type SerperConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type TavilyConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type SearchConfig = {
  defaultProvider?: SearchProvider;
  serper: SerperConfig;
  tavily: TavilyConfig;
};

export const defaultSerperConfig: SerperConfig = {
  timeoutMs: 30_000,
};

export const defaultTavilyConfig: TavilyConfig = {
  timeoutMs: 30_000,
};
