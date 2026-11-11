import type { LlamaParseTier, ParserProvider } from "./types.ts";

export type LlamaParseConfig = {
  apiKey?: string;
  baseUrl: string;
  requestTimeoutMs: number;
  jobTimeoutMs: number;
  pollIntervalMs: number;
  defaultTier: LlamaParseTier;
  defaultVersion: string;
};

export type PaddleOcrConfig = {
  accessToken?: string;
  baseUrl: string;
  requestTimeoutMs: number;
  jobTimeoutMs: number;
  pollIntervalMs: number;
};

export type ParserConfig = {
  defaultProvider?: ParserProvider;
  llamaparse: LlamaParseConfig;
  markitdown: MarkItDownConfig;
  paddleocr: PaddleOcrConfig;
};

export type MarkItDownConfig = {
  binary: string;
  timeoutMs: number;
};

export const defaultLlamaParseConfig: LlamaParseConfig = {
  baseUrl: "https://api.cloud.llamaindex.ai",
  requestTimeoutMs: 30_000,
  jobTimeoutMs: 30 * 60 * 1000,
  pollIntervalMs: 750,
  defaultTier: "agentic",
  defaultVersion: "latest",
};

export const defaultMarkItDownConfig: MarkItDownConfig = {
  binary: "markitdown",
  timeoutMs: 5 * 60 * 1000,
};

export const defaultPaddleOcrConfig: PaddleOcrConfig = {
  baseUrl: "https://paddleocr.aistudio-app.com",
  requestTimeoutMs: 60_000,
  jobTimeoutMs: 30 * 60 * 1000,
  pollIntervalMs: 5_000,
};
