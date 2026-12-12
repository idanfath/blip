import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  selectWeatherProvider,
  WeatherService,
  type ProviderWeatherCurrentRequest,
  type WeatherCurrentResult,
  type WeatherProvider,
} from "@src/services/weather/index.ts";

function currentResult(provider: WeatherProvider): WeatherCurrentResult {
  return {
    operation: "current",
    provider,
    location: {
      name: "Makassar",
      latitude: -5.15,
      longitude: 119.43,
      timezone: "Asia/Makassar",
    },
    units: {
      temperature: "°C",
      precipitation: "mm",
      windSpeed: "km/h",
      visibility: "km",
    },
    current: {
      validAt: "2026-08-04T08:00",
      condition: { category: "clear", providerCode: 0, text: "Clear" },
      temperature: 28,
      apparentTemperature: 31,
      humidityPercent: 75,
      precipitation: 0,
      cloudCoverPercent: 10,
      windSpeed: 10,
      windDirectionDegrees: 90,
      isDay: true,
    },
    source: { name: provider },
    disclaimer: "forecast disclaimer",
  };
}

function capability(provider: WeatherProvider, apiKey?: string) {
  const current = currentResult(provider);
  return {
    config: { apiKey, timeoutMs: 1_000 },
    current: async () => current,
    hourly: async () => ({
      ...current,
      operation: "hourly" as const,
      hours: [],
    }),
    forecast: async () => ({
      ...current,
      operation: "forecast" as const,
      days: [],
    }),
  };
}

describe("WeatherService", () => {
  test("caches canonical operation inputs and refreshes explicitly", async () => {
    const entries = new Map<string, unknown>();
    const ttls: number[] = [];
    const cache = {
      get<T>(namespace: string, key: string): T | undefined {
        return entries.get(`${namespace}:${key}`) as T | undefined;
      },
      set(namespace: string, key: string, value: unknown, ttlMs: number) {
        entries.set(`${namespace}:${key}`, value);
        ttls.push(ttlMs);
      },
    };
    const calls = { current: 0, hourly: 0, forecast: 0 };
    const current = currentResult("open-meteo");
    const openMeteo = {
      config: { apiKey: undefined, timeoutMs: 1_000 },
      current: async () => {
        calls.current += 1;
        return current;
      },
      hourly: async () => {
        calls.hourly += 1;
        return { ...current, operation: "hourly" as const, hours: [] };
      },
      forecast: async () => {
        calls.forecast += 1;
        return { ...current, operation: "forecast" as const, days: [] };
      },
    };
    const service = new WeatherService(openMeteo, capability("weatherapi"), {
      cache,
      cacheTtlMs: 1_234,
      outputWriter: async () => {},
    });

    await service.current({ target: { type: "place", query: " Makassar " } });
    await service.current({
      target: { type: "place", query: "Makassar" },
      units: "metric",
      outputPath: "storage/weather/cached.json",
    });
    await service.hourly({ target: { type: "place", query: "Makassar" } });
    await service.hourly({
      target: { type: "place", query: "Makassar" },
      hours: 24,
    });
    await service.forecast({
      target: { type: "coordinates", latitude: -5.15, longitude: 119.43 },
    });
    await service.forecast({
      target: { type: "coordinates", latitude: -5.15, longitude: 119.43 },
      days: 3,
    });
    await service.current({
      target: { type: "place", query: "Makassar" },
      fresh: true,
    });

    expect(calls).toEqual({ current: 2, hourly: 1, forecast: 1 });
    expect(ttls).toEqual([1_234, 1_234, 1_234, 1_234]);
  });

  test("defaults to Open-Meteo and supports explicit WeatherAPI", async () => {
    const service = new WeatherService(
      capability("open-meteo"),
      capability("weatherapi", "x"),
    );

    await expect(
      service.current({ target: { type: "place", query: "Makassar" } }),
    ).resolves.toMatchObject({ provider: "open-meteo" });
    await expect(
      service.current({
        target: { type: "place", query: "Makassar" },
        provider: "weatherapi",
      }),
    ).resolves.toMatchObject({ provider: "weatherapi" });
  });

  test("uses the configured default location when the target is omitted", async () => {
    let received: ProviderWeatherCurrentRequest | undefined;
    const openMeteo = {
      ...capability("open-meteo"),
      current: async (request: ProviderWeatherCurrentRequest) => {
        received = request;
        return currentResult("open-meteo");
      },
    };
    const service = new WeatherService(
      openMeteo,
      capability("weatherapi"),
      undefined,
      "Makassar, Indonesia",
    );

    await service.current({});

    expect(received?.target).toEqual({
      type: "place",
      query: "Makassar, Indonesia",
    });

    await service.current({
      target: { type: "coordinates", latitude: -5.15, longitude: 119.43 },
    });

    expect(received?.target).toEqual({
      type: "coordinates",
      latitude: -5.15,
      longitude: 119.43,
    });
  });

  test("requires a target when no default location is configured", async () => {
    const service = new WeatherService(
      capability("open-meteo"),
      capability("weatherapi"),
    );

    await expect(service.current({})).rejects.toThrow(
      "configure BLIP_WEATHER_LOCATION",
    );
  });

  test("applies named defaults and uses the injected output writer", async () => {
    let written = "";
    const service = new WeatherService(
      capability("open-meteo"),
      capability("weatherapi", "x"),
      {
        defaultProvider: "weatherapi",
        defaultLocation: "Makassar",
        outputWriter: async (_, contents) => {
          written = contents.toString();
        },
      },
    );

    await service.current({ outputPath: "weather.json" });
    expect(JSON.parse(written).provider).toBe("weatherapi");
  });

  test("writes normalized JSON output", async () => {
    let writtenPath = "";
    let writtenContents = "";
    const service = new WeatherService(
      capability("open-meteo"),
      capability("weatherapi"),
      undefined,
      undefined,
      async (path, contents) => {
        writtenPath = path;
        writtenContents = contents.toString();
      },
    );

    const result = await service.current({
      target: { type: "place", query: "Makassar" },
      outputPath: "storage/weather/makassar.json",
    });

    expect(result.outputPath).toBe(resolve("storage/weather/makassar.json"));
    expect(writtenPath).toBe(resolve("storage/weather/makassar.json"));
    expect(JSON.parse(writtenContents).provider).toBe("open-meteo");
  });
});

describe("selectWeatherProvider", () => {
  test("uses Open-Meteo by default and validates WeatherAPI configuration", () => {
    expect(selectWeatherProvider(undefined, undefined, false)).toBe(
      "open-meteo",
    );
    expect(selectWeatherProvider("weatherapi", undefined, true)).toBe(
      "weatherapi",
    );
    expect(() => selectWeatherProvider("weatherapi", undefined, false)).toThrow(
      "weather provider is not configured: weatherapi",
    );
  });
});
