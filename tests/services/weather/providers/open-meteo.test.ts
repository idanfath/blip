import { describe, expect, test } from "bun:test";

import { OpenMeteoProvider } from "@src/services/weather/index.ts";

describe("OpenMeteoProvider", () => {
  test("resolves a place and returns the upcoming hourly forecast", async () => {
    const urls: URL[] = [];
    const provider = new OpenMeteoProvider(
      { timeoutMs: 1_000 },
      async (input) => {
        const url = new URL(input.toString());
        urls.push(url);

        if (url.hostname === "geocoding-api.open-meteo.com") {
          return Response.json({
            results: [
              {
                name: "Makassar",
                admin1: "South Sulawesi",
                country: "Indonesia",
                country_code: "ID",
                latitude: -5.14861,
                longitude: 119.43194,
                timezone: "Asia/Makassar",
              },
            ],
          });
        }

        return Response.json({
          timezone: "Asia/Makassar",
          current: {
            time: "2026-08-04T08:15",
            temperature_2m: 28,
            relative_humidity_2m: 78,
            apparent_temperature: 32,
            is_day: 1,
            precipitation: 0,
            weather_code: 2,
            cloud_cover: 45,
            wind_speed_10m: 12,
            wind_direction_10m: 110,
            wind_gusts_10m: 18,
            visibility: 10_000,
          },
          hourly: {
            time: ["2026-08-04T08:00", "2026-08-04T09:00"],
            temperature_2m: [28, 29],
            relative_humidity_2m: [78, 75],
            apparent_temperature: [32, 33],
            is_day: [1, 1],
            precipitation: [0, 0.2],
            precipitation_probability: [10, 30],
            weather_code: [2, 61],
            cloud_cover: [45, 70],
            wind_speed_10m: [12, 13],
            wind_direction_10m: [110, 115],
            wind_gusts_10m: [18, 20],
            visibility: [10_000, 8_000],
          },
        });
      },
    );

    const result = await provider.hourly({
      target: { type: "place", query: "Makassar, Indonesia" },
      hours: 2,
    });

    expect(urls).toHaveLength(2);
    expect(urls[0]?.searchParams.get("name")).toBe("Makassar, Indonesia");
    expect(urls[1]?.pathname).toBe("/v1/forecast");
    expect(urls[1]?.searchParams.get("timezone")).toBe("auto");
    expect(urls[1]?.searchParams.get("forecast_days")).toBe("2");
    expect(result.location).toMatchObject({
      name: "Makassar",
      countryCode: "ID",
      timezone: "Asia/Makassar",
    });
    expect(result.current.condition.category).toBe("cloudy");
    expect(result.hours).toHaveLength(2);
    expect(result.hours[1]).toMatchObject({
      condition: { category: "rain", providerCode: 61 },
      precipitationProbability: 30,
      visibility: 8,
    });
  });

  test("uses customer endpoints and imperial units when configured", async () => {
    let requestUrl: URL | undefined;
    const provider = new OpenMeteoProvider(
      { apiKey: "customer-key", timeoutMs: 1_000 },
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json({
          timezone: "Asia/Makassar",
          current: {
            time: "2026-08-04T08:15",
            temperature_2m: 82,
            relative_humidity_2m: 78,
            apparent_temperature: 90,
            is_day: 1,
            precipitation: 0,
            weather_code: 0,
            cloud_cover: 0,
            wind_speed_10m: 7,
            wind_direction_10m: 100,
            wind_gusts_10m: 10,
            visibility: 16_093.44,
          },
        });
      },
    );

    const result = await provider.current({
      target: {
        type: "coordinates",
        latitude: -5.14861,
        longitude: 119.43194,
      },
      units: "imperial",
    });

    expect(requestUrl?.hostname).toBe("customer-api.open-meteo.com");
    expect(requestUrl?.searchParams.get("apikey")).toBe("customer-key");
    expect(requestUrl?.searchParams.get("temperature_unit")).toBe("fahrenheit");
    expect(result.units).toEqual({
      temperature: "°F",
      precipitation: "in",
      windSpeed: "mph",
      visibility: "mi",
    });
    expect(result.current.visibility).toBeCloseTo(10);
  });
});
