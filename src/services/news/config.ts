import type { NewsProvider } from "./types.ts";

export type GNewsConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type NewsConfig = {
  defaultProvider?: NewsProvider;
  gnews: GNewsConfig;
};

export const defaultGNewsConfig: GNewsConfig = {
  timeoutMs: 30_000,
};
