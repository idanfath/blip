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
  defaultProvider?: NewsProvider;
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
