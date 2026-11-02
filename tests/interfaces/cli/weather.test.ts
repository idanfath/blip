import { describe, expect, test } from "bun:test";

import {
  formatWeatherJson,
  formatWeatherResult,
  parseWeatherCommand,
} from "@src/interfaces/cli/commands/weather.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseWeatherCommand", () => {
  test("parses place-based hourly requests", () => {
    expect(
      parseWeatherCommand([
        "hourly",
        "Makassar, Indonesia",
        "--provider",
        "weatherapi",
        "--hours",
        "12",
        "--units",
        "imperial",
        "--out",
        "storage/weather/hourly.json",
        "--force",
        "--fresh",
        "--json",
      ]),
    ).toEqual({
      operation: "hourly",
      request: {
        target: { type: "place", query: "Makassar, Indonesia" },
        provider: "weatherapi",
        units: "imperial",
        hours: 12,
        outputPath: "storage/weather/hourly.json",
        overwrite: true,
        fresh: true,
      },
      json: true,
    });
  });

  test("parses coordinate-based forecasts", () => {
    expect(
      parseWeatherCommand([
        "forecast",
        "--latitude",
        "-5.15",
        "--longitude",
        "119.43",
        "--days",
        "7",
      ]),
    ).toEqual({
      operation: "forecast",
      request: {
        target: {
          type: "coordinates",
          latitude: -5.15,
          longitude: 119.43,
        },
        provider: undefined,
        units: undefined,
        days: 7,
        outputPath: undefined,
        overwrite: false,
        fresh: false,
      },
      json: false,
    });
  });

  test("parses json output", () => {
    expect(parseWeatherCommand(["current", "--json"])).toMatchObject({
      operation: "current",
      json: true,
    });
  });

  test("allows an omitted target for the configured default location", () => {
    expect(parseWeatherCommand(["current"])).toEqual({
      operation: "current",
      request: {
        target: undefined,
        provider: undefined,
        units: undefined,
        outputPath: undefined,
        overwrite: false,
        fresh: false,
      },
      json: false,
    });
  });

  test("rejects incomplete or conflicting targets", () => {
    expect(() =>
      parseWeatherCommand(["current", "Makassar", "--latitude", "-5"]),
    ).toThrow("cannot be used together");
    expect(() => parseWeatherCommand(["current", "--latitude", "-5"])).toThrow(
      "both --latitude and --longitude",
    );
  });
});

describe("formatWeatherResult", () => {
  test("formats current conditions and attribution", () => {
    const output = formatWeatherResult({
      operation: "current",
      provider: "open-meteo",
      location: {
        name: "Makassar",
        country: "Indonesia",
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
        condition: {
          category: "cloudy",
          providerCode: 2,
          text: "Partly cloudy",
        },
        temperature: 28,
        apparentTemperature: 32,
        humidityPercent: 78,
        precipitation: 0,
        cloudCoverPercent: 45,
        windSpeed: 12,
        windDirectionDegrees: 110,
        isDay: true,
      },
      source: {
        name: "Open-Meteo",
        attribution: "Weather data by Open-Meteo",
      },
      disclaimer: "Forecasts are probabilistic.",
    });

    expect(output).toContain("weather current (open-meteo)");
    expect(output).toContain("location: Makassar, Indonesia");
    expect(output).toContain("28°C");
    expect(output).toContain("source: Weather data by Open-Meteo");
    expect(output).toContain("note: Forecasts are probabilistic.");
  });
});

describe("formatWeatherJson", () => {
  test("formats normalized JSON", () => {
    const result = {
      operation: "current" as const,
      provider: "open-meteo" as const,
      location: {
        name: "Makassar",
        country: "Indonesia",
        latitude: -5.15,
        longitude: 119.43,
        timezone: "Asia/Makassar",
      },
      units: {
        temperature: "°C" as const,
        precipitation: "mm" as const,
        windSpeed: "km/h" as const,
        visibility: "km" as const,
      },
      current: {
        validAt: "2026-08-04T08:00",
        condition: {
          category: "cloudy" as const,
          providerCode: 2,
          text: "Partly cloudy",
        },
        temperature: 28,
        apparentTemperature: 32,
        humidityPercent: 78,
        precipitation: 0,
        cloudCoverPercent: 45,
        windSpeed: 12,
        windDirectionDegrees: 110,
        isDay: true,
      },
      source: { name: "Open-Meteo" },
      disclaimer: "Forecasts are probabilistic.",
    };
    expect(formatWeatherJson(result)).toBe(
      `${JSON.stringify(result, null, 2)}\n`,
    );
  });
});
