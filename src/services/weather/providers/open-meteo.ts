import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { OpenMeteoConfig } from "../config.ts";
import { readWmoCondition } from "../conditions.ts";
import type {
  ProviderWeatherCurrentRequest,
  ProviderWeatherForecastRequest,
  ProviderWeatherHourlyRequest,
  WeatherCurrent,
  WeatherCurrentResult,
  WeatherDay,
  WeatherForecastResult,
  WeatherHour,
  WeatherHourlyResult,
  WeatherLocation,
  WeatherTarget,
  WeatherUnitSystem,
  WeatherUnits,
} from "../types.ts";
import {
  validateWeatherCurrentRequest,
  validateWeatherForecastRequest,
  validateWeatherHourlyRequest,
} from "../validation.ts";

const OPEN_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const CUSTOMER_FORECAST_URL = "https://customer-api.open-meteo.com/v1/forecast";
const OPEN_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const CUSTOMER_GEOCODING_URL =
  "https://customer-geocoding-api.open-meteo.com/v1/search";
const DISCLAIMER =
  "Weather forecasts are probabilistic and should not be the sole basis for safety-critical decisions.";

type OpenMeteoBaseResult = Omit<WeatherCurrentResult, "operation"> & {
  operation: "current" | "hourly" | "forecast";
};

const currentVariables = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "cloud_cover",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "visibility",
].join(",");

const hourlyVariables = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "precipitation_probability",
  "weather_code",
  "cloud_cover",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "visibility",
].join(",");

const dailyVariables = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "apparent_temperature_max",
  "apparent_temperature_min",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "sunrise",
  "sunset",
].join(",");

export class OpenMeteoProvider {
  constructor(
    readonly config: OpenMeteoConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async current(
    request: ProviderWeatherCurrentRequest,
  ): Promise<WeatherCurrentResult> {
    const validated = validateWeatherCurrentRequest(request);
    const location = await this.resolveLocation(
      validated.target,
      validated.signal,
    );
    const url = this.createForecastUrl(location, validated.units);
    url.searchParams.set("current", currentVariables);
    const payload = await this.request(url, "current", validated.signal);

    return this.createBaseResult("current", payload, location, validated.units);
  }

  async hourly(
    request: ProviderWeatherHourlyRequest,
  ): Promise<WeatherHourlyResult> {
    const validated = validateWeatherHourlyRequest(request);
    const location = await this.resolveLocation(
      validated.target,
      validated.signal,
    );
    const url = this.createForecastUrl(location, validated.units);
    url.searchParams.set("current", currentVariables);
    url.searchParams.set("hourly", hourlyVariables);
    url.searchParams.set(
      "forecast_days",
      String(Math.min(8, Math.ceil((validated.hours + 23) / 24))),
    );
    const payload = await this.request(
      url,
      "hourly forecast",
      validated.signal,
    );
    const base = this.createBaseResult(
      "hourly",
      payload,
      location,
      validated.units,
    );

    return {
      ...base,
      hours: readHourly(payload, validated.hours, validated.units),
    };
  }

  async forecast(
    request: ProviderWeatherForecastRequest,
  ): Promise<WeatherForecastResult> {
    const validated = validateWeatherForecastRequest(request);
    const location = await this.resolveLocation(
      validated.target,
      validated.signal,
    );
    const url = this.createForecastUrl(location, validated.units);
    url.searchParams.set("current", currentVariables);
    url.searchParams.set("daily", dailyVariables);
    url.searchParams.set("forecast_days", String(validated.days));
    const payload = await this.request(url, "daily forecast", validated.signal);
    const base = this.createBaseResult(
      "forecast",
      payload,
      location,
      validated.units,
    );

    return {
      ...base,
      days: readDaily(payload, validated.days),
    };
  }

  private createBaseResult(
    operation: "current",
    payload: unknown,
    location: WeatherLocation,
    units: WeatherUnitSystem,
  ): WeatherCurrentResult;
  private createBaseResult(
    operation: "hourly",
    payload: unknown,
    location: WeatherLocation,
    units: WeatherUnitSystem,
  ): Omit<WeatherHourlyResult, "hours">;
  private createBaseResult(
    operation: "forecast",
    payload: unknown,
    location: WeatherLocation,
    units: WeatherUnitSystem,
  ): Omit<WeatherForecastResult, "days">;
  private createBaseResult(
    operation: "current" | "hourly" | "forecast",
    payload: unknown,
    location: WeatherLocation,
    units: WeatherUnitSystem,
  ): OpenMeteoBaseResult {
    const record = readRecord(
      payload,
      "Open-Meteo returned an invalid response",
    );
    const timezone = readRequiredString(record, "timezone");

    return {
      operation,
      provider: "open-meteo" as const,
      location: { ...location, timezone },
      units: weatherUnits(units),
      current: readCurrent(record, units),
      source: {
        name: "Open-Meteo",
        attribution: "Weather data by Open-Meteo; location data by GeoNames",
        license: "CC BY 4.0",
      },
      disclaimer: DISCLAIMER,
    };
  }

  private async resolveLocation(
    target: WeatherTarget,
    signal: AbortSignal | undefined,
  ): Promise<WeatherLocation> {
    if (target.type === "coordinates") {
      return {
        name: `${target.latitude}, ${target.longitude}`,
        latitude: target.latitude,
        longitude: target.longitude,
        timezone: "auto",
      };
    }

    const url = new URL(
      this.config.apiKey?.trim() ? CUSTOMER_GEOCODING_URL : OPEN_GEOCODING_URL,
    );
    url.searchParams.set("name", target.query);
    url.searchParams.set("count", "1");
    url.searchParams.set("language", "en");
    this.setApiKey(url);
    const payload = await this.request(url, "location lookup", signal);
    const record = readRecord(
      payload,
      "Open-Meteo returned an invalid location response",
    );
    const results = record.results;

    if (!Array.isArray(results) || results.length === 0) {
      throw new Error(`weather location was not found: ${target.query}`);
    }

    const match = readRecord(
      results[0],
      "Open-Meteo returned an invalid location response",
    );

    return {
      name: readRequiredString(match, "name"),
      ...(readOptionalString(match, "admin1")
        ? { region: readOptionalString(match, "admin1") }
        : {}),
      ...(readOptionalString(match, "country")
        ? { country: readOptionalString(match, "country") }
        : {}),
      ...(readOptionalString(match, "country_code")
        ? { countryCode: readOptionalString(match, "country_code") }
        : {}),
      latitude: readRequiredNumber(match, "latitude"),
      longitude: readRequiredNumber(match, "longitude"),
      timezone: readRequiredString(match, "timezone"),
    };
  }

  private createForecastUrl(
    location: WeatherLocation,
    units: WeatherUnitSystem,
  ): URL {
    const url = new URL(
      this.config.apiKey?.trim() ? CUSTOMER_FORECAST_URL : OPEN_FORECAST_URL,
    );
    url.searchParams.set("latitude", String(location.latitude));
    url.searchParams.set("longitude", String(location.longitude));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set(
      "temperature_unit",
      units === "metric" ? "celsius" : "fahrenheit",
    );
    url.searchParams.set("wind_speed_unit", units === "metric" ? "kmh" : "mph");
    url.searchParams.set(
      "precipitation_unit",
      units === "metric" ? "mm" : "inch",
    );
    this.setApiKey(url);
    return url;
  }

  private setApiKey(url: URL): void {
    const apiKey = this.config.apiKey?.trim();

    if (apiKey) {
      url.searchParams.set("apikey", apiKey);
    }
  }

  private async request(
    url: URL,
    label: string,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        { method: "GET", signal },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`Open-Meteo ${label} request timed out`);
      }

      throw new Error(`Open-Meteo ${label} request failed`);
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(`Open-Meteo ${label} request was rate limited`);
      }

      if (response.status === 401 || response.status === 403) {
        throw new Error("Open-Meteo API key is invalid or unauthorized");
      }

      throw new Error(
        `Open-Meteo ${label} failed with status ${response.status}`,
      );
    }

    try {
      return await response.json();
    } catch {
      throw new Error(`Open-Meteo ${label} returned invalid JSON`);
    }
  }
}

function readCurrent(
  payload: Record<string, unknown>,
  units: WeatherUnitSystem,
): WeatherCurrent {
  const current = readRecord(
    payload.current,
    "Open-Meteo returned invalid current weather",
  );

  return {
    validAt: readRequiredString(current, "time"),
    condition: readWmoCondition(readRequiredNumber(current, "weather_code")),
    temperature: readRequiredNumber(current, "temperature_2m"),
    apparentTemperature: readRequiredNumber(current, "apparent_temperature"),
    humidityPercent: readRequiredNumber(current, "relative_humidity_2m"),
    precipitation: readRequiredNumber(current, "precipitation"),
    cloudCoverPercent: readRequiredNumber(current, "cloud_cover"),
    windSpeed: readRequiredNumber(current, "wind_speed_10m"),
    windDirectionDegrees: readRequiredNumber(current, "wind_direction_10m"),
    ...(readOptionalNumber(current, "wind_gusts_10m") !== undefined
      ? { windGust: readOptionalNumber(current, "wind_gusts_10m") }
      : {}),
    ...(convertVisibility(readOptionalNumber(current, "visibility"), units) !==
    undefined
      ? {
          visibility: convertVisibility(
            readOptionalNumber(current, "visibility"),
            units,
          ),
        }
      : {}),
    isDay: readRequiredNumber(current, "is_day") === 1,
  };
}

function readHourly(
  payload: unknown,
  maxHours: number,
  units: WeatherUnitSystem,
): WeatherHour[] {
  const record = readRecord(
    payload,
    "Open-Meteo returned an invalid hourly response",
  );
  const current = readRecord(
    record.current,
    "Open-Meteo returned invalid current weather",
  );
  const hourly = readRecord(
    record.hourly,
    "Open-Meteo returned invalid hourly weather",
  );
  const times = readArray(hourly, "time");
  const start = readRequiredString(current, "time").slice(0, 13) + ":00";
  const result: WeatherHour[] = [];

  for (
    let index = 0;
    index < times.length && result.length < maxHours;
    index += 1
  ) {
    const validAt = times[index];

    if (typeof validAt !== "string" || validAt < start) {
      continue;
    }

    result.push({
      validAt,
      condition: readWmoCondition(
        readArrayNumber(hourly, "weather_code", index),
      ),
      temperature: readArrayNumber(hourly, "temperature_2m", index),
      apparentTemperature: readArrayNumber(
        hourly,
        "apparent_temperature",
        index,
      ),
      humidityPercent: readArrayNumber(hourly, "relative_humidity_2m", index),
      precipitation: readArrayNumber(hourly, "precipitation", index),
      ...(readOptionalArrayNumber(
        hourly,
        "precipitation_probability",
        index,
      ) !== undefined
        ? {
            precipitationProbability: readOptionalArrayNumber(
              hourly,
              "precipitation_probability",
              index,
            ),
          }
        : {}),
      cloudCoverPercent: readArrayNumber(hourly, "cloud_cover", index),
      windSpeed: readArrayNumber(hourly, "wind_speed_10m", index),
      windDirectionDegrees: readArrayNumber(
        hourly,
        "wind_direction_10m",
        index,
      ),
      ...(readOptionalArrayNumber(hourly, "wind_gusts_10m", index) !== undefined
        ? {
            windGust: readOptionalArrayNumber(hourly, "wind_gusts_10m", index),
          }
        : {}),
      ...(convertVisibility(
        readOptionalArrayNumber(hourly, "visibility", index),
        units,
      ) !== undefined
        ? {
            visibility: convertVisibility(
              readOptionalArrayNumber(hourly, "visibility", index),
              units,
            ),
          }
        : {}),
      isDay: readArrayNumber(hourly, "is_day", index) === 1,
    });
  }

  return result;
}

function readDaily(payload: unknown, maxDays: number): WeatherDay[] {
  const record = readRecord(
    payload,
    "Open-Meteo returned an invalid daily response",
  );
  const daily = readRecord(
    record.daily,
    "Open-Meteo returned invalid daily weather",
  );
  const dates = readArray(daily, "time");
  const result: WeatherDay[] = [];

  for (
    let index = 0;
    index < dates.length && result.length < maxDays;
    index += 1
  ) {
    const date = dates[index];

    if (typeof date !== "string") {
      continue;
    }

    result.push({
      date,
      condition: readWmoCondition(
        readArrayNumber(daily, "weather_code", index),
      ),
      temperatureMin: readArrayNumber(daily, "temperature_2m_min", index),
      temperatureMax: readArrayNumber(daily, "temperature_2m_max", index),
      ...(readOptionalArrayNumber(daily, "apparent_temperature_min", index) !==
      undefined
        ? {
            apparentTemperatureMin: readOptionalArrayNumber(
              daily,
              "apparent_temperature_min",
              index,
            ),
          }
        : {}),
      ...(readOptionalArrayNumber(daily, "apparent_temperature_max", index) !==
      undefined
        ? {
            apparentTemperatureMax: readOptionalArrayNumber(
              daily,
              "apparent_temperature_max",
              index,
            ),
          }
        : {}),
      precipitationTotal: readArrayNumber(daily, "precipitation_sum", index),
      ...(readOptionalArrayNumber(
        daily,
        "precipitation_probability_max",
        index,
      ) !== undefined
        ? {
            precipitationProbabilityMax: readOptionalArrayNumber(
              daily,
              "precipitation_probability_max",
              index,
            ),
          }
        : {}),
      windSpeedMax: readArrayNumber(daily, "wind_speed_10m_max", index),
      ...(readOptionalArrayNumber(daily, "wind_gusts_10m_max", index) !==
      undefined
        ? {
            windGustMax: readOptionalArrayNumber(
              daily,
              "wind_gusts_10m_max",
              index,
            ),
          }
        : {}),
      ...(readOptionalArrayString(daily, "sunrise", index)
        ? { sunrise: readOptionalArrayString(daily, "sunrise", index) }
        : {}),
      ...(readOptionalArrayString(daily, "sunset", index)
        ? { sunset: readOptionalArrayString(daily, "sunset", index) }
        : {}),
    });
  }

  return result;
}

function weatherUnits(units: WeatherUnitSystem): WeatherUnits {
  return units === "metric"
    ? {
        temperature: "°C",
        precipitation: "mm",
        windSpeed: "km/h",
        visibility: "km",
      }
    : {
        temperature: "°F",
        precipitation: "in",
        windSpeed: "mph",
        visibility: "mi",
      };
}

function convertVisibility(
  meters: number | undefined,
  units: WeatherUnitSystem,
): number | undefined {
  if (meters === undefined) return undefined;
  return units === "metric" ? meters / 1_000 : meters / 1_609.344;
}

function readRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }

  return value as Record<string, unknown>;
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = record[key];

  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Open-Meteo returned an invalid response");
  }

  return value.trim();
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readRequiredNumber(
  record: Record<string, unknown>,
  key: string,
): number {
  const value = record[key];

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Open-Meteo returned an invalid response");
  }

  return value;
}

function readOptionalNumber(
  record: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readArray(record: Record<string, unknown>, key: string): unknown[] {
  const value = record[key];

  if (!Array.isArray(value)) {
    throw new Error("Open-Meteo returned an invalid response");
  }

  return value;
}

function readArrayNumber(
  record: Record<string, unknown>,
  key: string,
  index: number,
): number {
  const value = readArray(record, key)[index];

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Open-Meteo returned an invalid response");
  }

  return value;
}

function readOptionalArrayNumber(
  record: Record<string, unknown>,
  key: string,
  index: number,
): number | undefined {
  const value = record[key];

  if (!Array.isArray(value)) return undefined;
  const item = value[index];
  return typeof item === "number" && Number.isFinite(item) ? item : undefined;
}

function readOptionalArrayString(
  record: Record<string, unknown>,
  key: string,
  index: number,
): string | undefined {
  const value = record[key];

  if (!Array.isArray(value)) return undefined;
  const item = value[index];
  return typeof item === "string" && item.trim() ? item.trim() : undefined;
}
