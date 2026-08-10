import type { NewsProvider } from "./types.ts";

export type GNewsConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type CurrentsConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type NewsDataConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type NewsConfig = {
  defaultLanguage?: string;
  defaultCountry?: string;
  defaultProvider?: NewsProvider;
  cacheTtlMs: number;
  gnews: GNewsConfig;
  currents: CurrentsConfig;
  newsdata: NewsDataConfig;
};

export const defaultGNewsConfig: GNewsConfig = {
  timeoutMs: 30_000,
};

export const defaultCurrentsConfig: CurrentsConfig = {
  timeoutMs: 30_000,
};

export const defaultNewsDataConfig: NewsDataConfig = {
  timeoutMs: 30_000,
};

export const defaultNewsCacheTtlMs = 300_000;
