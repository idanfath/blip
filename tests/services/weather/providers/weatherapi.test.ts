import { describe, expect, test } from "bun:test";

import { WeatherApiProvider } from "@src/services/weather/index.ts";

const location = {
  name: "Makassar",
  region: "South Sulawesi",
  country: "Indonesia",
  lat: -5.15,
  lon: 119.43,
  tz_id: "Asia/Makassar",
};

const current = {
  last_updated_epoch: 1_775_439_600,
  last_updated: "2026-08-04 08:00",
  temp_c: 28,
  temp_f: 82.4,
  is_day: 1,
  condition: { text: "Partly cloudy", code: 1003 },
  wind_mph: 7.5,
  wind_kph: 12,
  wind_degree: 110,
  precip_mm: 0,
  precip_in: 0,
  humidity: 78,
  cloud: 45,
  feelslike_c: 32,
  feelslike_f: 89.6,
  vis_km: 10,
  vis_miles: 6.2,
  gust_mph: 11.2,
  gust_kph: 18,
};

describe("WeatherApiProvider", () => {
  test("returns current, hourly, and daily forecast data", async () => {
    let requestUrl: URL | undefined;
    const provider = new WeatherApiProvider(
      { apiKey: "weather-key", timeoutMs: 1_000 },
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json({
          location,
          current,
          forecast: {
            forecastday: [
              {
                date: "2026-08-04",
                day: {
                  maxtemp_c: 31,
                  maxtemp_f: 87.8,
                  mintemp_c: 24,
                  mintemp_f: 75.2,
                  totalprecip_mm: 4,
                  totalprecip_in: 0.16,
                  maxwind_kph: 22,
                  maxwind_mph: 13.7,
                  daily_chance_of_rain: 70,
                  condition: { text: "Moderate rain", code: 1189 },
                },
                astro: { sunrise: "06:05 AM", sunset: "06:01 PM" },
                hour: [
                  {
                    time_epoch: 1_775_439_600,
                    time: "2026-08-04 08:00",
                    temp_c: 28,
                    temp_f: 82.4,
                    feelslike_c: 32,
                    feelslike_f: 89.6,
                    is_day: 1,
                    condition: { text: "Partly cloudy", code: 1003 },
                    wind_mph: 7.5,
                    wind_kph: 12,
                    wind_degree: 110,
                    precip_mm: 0,
                    precip_in: 0,
                    chance_of_rain: "10",
                    humidity: 78,
                    cloud: 45,
                    vis_km: 10,
                    vis_miles: 6.2,
                    gust_mph: 11.2,
                    gust_kph: 18,
                  },
                ],
              },
            ],
          },
        });
      },
    );

    const result = await provider.forecast({
      target: { type: "place", query: "Makassar, Indonesia" },
      days: 1,
    });

    expect(requestUrl?.pathname).toBe("/v1/forecast.json");
    expect(requestUrl?.searchParams.get("q")).toBe("Makassar, Indonesia");
    expect(requestUrl?.searchParams.get("days")).toBe("1");
    expect(result.location.timezone).toBe("Asia/Makassar");
    expect(result.current.condition.category).toBe("cloudy");
    expect(result.days).toEqual([
      {
        date: "2026-08-04",
        condition: {
          category: "rain",
          providerCode: 1189,
          text: "Moderate rain",
        },
        temperatureMin: 24,
        temperatureMax: 31,
        precipitationTotal: 4,
        precipitationProbabilityMax: 70,
        windSpeedMax: 22,
        sunrise: "2026-08-04T06:05",
        sunset: "2026-08-04T18:01",
      },
    ]);
  });

  test("maps structured errors without exposing the request key", async () => {
    const provider = new WeatherApiProvider(
      { apiKey: "secret-weather-key", timeoutMs: 1_000 },
      async () =>
        Response.json(
          { error: { code: 2007, message: "quota exceeded" } },
          { status: 403 },
        ),
    );

    const error = await provider
      .current({ target: { type: "place", query: "Makassar" } })
      .catch((value: unknown) => value);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      "WeatherAPI monthly quota was exceeded",
    );
    expect((error as Error).message).not.toContain("secret-weather-key");
  });
});
