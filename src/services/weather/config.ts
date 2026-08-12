import type { WeatherProvider } from "./types.ts";

export type OpenMeteoConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type WeatherApiConfig = {
  apiKey?: string;
  timeoutMs: number;
};

export type WeatherConfig = {
  defaultLocation?: string;
  defaultProvider?: WeatherProvider;
  cacheTtlMs: number;
  openMeteo: OpenMeteoConfig;
  weatherApi: WeatherApiConfig;
};

export const defaultOpenMeteoConfig: OpenMeteoConfig = {
  timeoutMs: 30_000,
};

export const defaultWeatherApiConfig: WeatherApiConfig = {
  timeoutMs: 30_000,
};

export const defaultWeatherCacheTtlMs = 15 * 60_000;
