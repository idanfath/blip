import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { WeatherApiConfig } from "../config.ts";
import { readWeatherApiCondition } from "../conditions.ts";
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

const WEATHER_API_BASE_URL = "https://api.weatherapi.com/v1/";
const DISCLAIMER =
  "Weather forecasts are probabilistic and should not be the sole basis for safety-critical decisions.";

export class WeatherApiProvider {
  constructor(
    readonly config: WeatherApiConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async current(
    request: ProviderWeatherCurrentRequest,
  ): Promise<WeatherCurrentResult> {
    const validated = validateWeatherCurrentRequest(request);
    const payload = await this.request(
      "current.json",
      validated.target,
      undefined,
      validated.signal,
    );
    const parsed = readBase(payload, validated.units);

    return {
      operation: "current",
      provider: "weatherapi",
      ...parsed,
    };
  }

  async hourly(
    request: ProviderWeatherHourlyRequest,
  ): Promise<WeatherHourlyResult> {
    const validated = validateWeatherHourlyRequest(request);
    const days = Math.min(8, Math.ceil((validated.hours + 23) / 24));
    const payload = await this.request(
      "forecast.json",
      validated.target,
      days,
      validated.signal,
    );
    const parsed = readBase(payload, validated.units);

    return {
      operation: "hourly",
      provider: "weatherapi",
      ...parsed,
      hours: readHours(payload, validated.units, validated.hours),
    };
  }

  async forecast(
    request: ProviderWeatherForecastRequest,
  ): Promise<WeatherForecastResult> {
    const validated = validateWeatherForecastRequest(request);
    const payload = await this.request(
      "forecast.json",
      validated.target,
      validated.days,
      validated.signal,
    );
    const parsed = readBase(payload, validated.units);

    return {
      operation: "forecast",
      provider: "weatherapi",
      ...parsed,
      days: readDays(payload, validated.units, validated.days),
    };
  }

  private async request(
    endpoint: string,
    target: WeatherTarget,
    days: number | undefined,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    const apiKey = this.config.apiKey?.trim();

    if (!apiKey) {
      throw new Error("WeatherAPI key is not configured");
    }

    const url = new URL(endpoint, WEATHER_API_BASE_URL);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("q", targetQuery(target));
    url.searchParams.set("aqi", "no");

    if (days !== undefined) {
      url.searchParams.set("days", String(days));
      url.searchParams.set("alerts", "no");
    }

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
        throw new Error("WeatherAPI request timed out");
      }

      throw new Error("WeatherAPI request failed");
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("WeatherAPI returned invalid JSON");
    }

    if (!response.ok) {
      throw createWeatherApiError(payload, response.status);
    }

    return payload;
  }
}

function readBase(payload: unknown, units: WeatherUnitSystem) {
  const record = readRecord(payload, "WeatherAPI returned an invalid response");

  return {
    location: readLocation(record.location),
    units: weatherUnits(units),
    current: readCurrent(record.current, units),
    source: {
      name: "WeatherAPI.com",
      attribution: "Weather data by WeatherAPI.com",
    },
    disclaimer: DISCLAIMER,
  };
}

function readLocation(value: unknown): WeatherLocation {
  const location = readRecord(value, "WeatherAPI returned an invalid location");

  return {
    name: readRequiredString(location, "name"),
    ...(readOptionalString(location, "region")
      ? { region: readOptionalString(location, "region") }
      : {}),
    ...(readOptionalString(location, "country")
      ? { country: readOptionalString(location, "country") }
      : {}),
    latitude: readRequiredNumber(location, "lat"),
    longitude: readRequiredNumber(location, "lon"),
    timezone: readRequiredString(location, "tz_id"),
  };
}

function readCurrent(value: unknown, units: WeatherUnitSystem): WeatherCurrent {
  const current = readRecord(
    value,
    "WeatherAPI returned invalid current weather",
  );
  const condition = readCondition(current.condition);
  return {
    validAt: normalizeLocalDateTime(
      readRequiredString(current, "last_updated"),
    ),
    condition,
    temperature: readUnitNumber(current, "temp", units),
    apparentTemperature: readUnitNumber(current, "feelslike", units),
    humidityPercent: readRequiredNumber(current, "humidity"),
    precipitation: readUnitNumber(current, "precip", units),
    cloudCoverPercent: readRequiredNumber(current, "cloud"),
    windSpeed: readUnitNumber(current, "wind", units),
    windDirectionDegrees: readRequiredNumber(current, "wind_degree"),
    ...(readOptionalUnitNumber(current, "gust", units) !== undefined
      ? { windGust: readOptionalUnitNumber(current, "gust", units) }
      : {}),
    ...(readOptionalUnitNumber(current, "vis", units) !== undefined
      ? { visibility: readOptionalUnitNumber(current, "vis", units) }
      : {}),
    isDay: readRequiredNumber(current, "is_day") === 1,
  };
}

function readHours(
  payload: unknown,
  units: WeatherUnitSystem,
  maxHours: number,
): WeatherHour[] {
  const record = readRecord(payload, "WeatherAPI returned an invalid response");
  const current = readRecord(
    record.current,
    "WeatherAPI returned invalid current weather",
  );
  const startEpoch = readRequiredNumber(current, "last_updated_epoch") - 3_600;
  const forecast = readRecord(
    record.forecast,
    "WeatherAPI returned invalid forecast",
  );
  const forecastDays = readArray(forecast, "forecastday");
  const result: WeatherHour[] = [];

  for (const dayValue of forecastDays) {
    const day = readRecord(
      dayValue,
      "WeatherAPI returned invalid forecast day",
    );
    const hours = readArray(day, "hour");

    for (const hourValue of hours) {
      const hour = readRecord(
        hourValue,
        "WeatherAPI returned invalid forecast hour",
      );
      const epoch = readRequiredNumber(hour, "time_epoch");

      if (epoch < startEpoch) continue;

      result.push({
        validAt: normalizeLocalDateTime(readRequiredString(hour, "time")),
        condition: readCondition(hour.condition),
        temperature: readUnitNumber(hour, "temp", units),
        apparentTemperature: readUnitNumber(hour, "feelslike", units),
        humidityPercent: readRequiredNumber(hour, "humidity"),
        precipitation: readUnitNumber(hour, "precip", units),
        ...(readOptionalFlexibleNumber(hour, "chance_of_rain") !== undefined
          ? {
              precipitationProbability: readOptionalFlexibleNumber(
                hour,
                "chance_of_rain",
              ),
            }
          : {}),
        cloudCoverPercent: readRequiredNumber(hour, "cloud"),
        windSpeed: readUnitNumber(hour, "wind", units),
        windDirectionDegrees: readRequiredNumber(hour, "wind_degree"),
        ...(readOptionalUnitNumber(hour, "gust", units) !== undefined
          ? { windGust: readOptionalUnitNumber(hour, "gust", units) }
          : {}),
        ...(readOptionalUnitNumber(hour, "vis", units) !== undefined
          ? { visibility: readOptionalUnitNumber(hour, "vis", units) }
          : {}),
        isDay: readRequiredNumber(hour, "is_day") === 1,
      });

      if (result.length === maxHours) return result;
    }
  }

  return result;
}

function readDays(
  payload: unknown,
  units: WeatherUnitSystem,
  maxDays: number,
): WeatherDay[] {
  const record = readRecord(payload, "WeatherAPI returned an invalid response");
  const forecast = readRecord(
    record.forecast,
    "WeatherAPI returned invalid forecast",
  );
  const forecastDays = readArray(forecast, "forecastday");
  const result: WeatherDay[] = [];

  for (const value of forecastDays) {
    if (result.length === maxDays) break;
    const item = readRecord(value, "WeatherAPI returned invalid forecast day");
    const day = readRecord(
      item.day,
      "WeatherAPI returned invalid forecast day",
    );
    const astro = readRecord(
      item.astro,
      "WeatherAPI returned invalid astronomy data",
    );
    const date = readRequiredString(item, "date");

    result.push({
      date,
      condition: readCondition(day.condition),
      temperatureMin: readUnitNumber(day, "mintemp", units),
      temperatureMax: readUnitNumber(day, "maxtemp", units),
      ...(readOptionalUnitNumber(day, "minfeelslike", units) !== undefined
        ? {
            apparentTemperatureMin: readOptionalUnitNumber(
              day,
              "minfeelslike",
              units,
            ),
          }
        : {}),
      ...(readOptionalUnitNumber(day, "maxfeelslike", units) !== undefined
        ? {
            apparentTemperatureMax: readOptionalUnitNumber(
              day,
              "maxfeelslike",
              units,
            ),
          }
        : {}),
      precipitationTotal: readUnitNumber(day, "totalprecip", units),
      ...(readOptionalFlexibleNumber(day, "daily_chance_of_rain") !== undefined
        ? {
            precipitationProbabilityMax: readOptionalFlexibleNumber(
              day,
              "daily_chance_of_rain",
            ),
          }
        : {}),
      windSpeedMax: readUnitNumber(day, "maxwind", units),
      ...(normalizeAstroTime(date, readOptionalString(astro, "sunrise"))
        ? {
            sunrise: normalizeAstroTime(
              date,
              readOptionalString(astro, "sunrise"),
            ),
          }
        : {}),
      ...(normalizeAstroTime(date, readOptionalString(astro, "sunset"))
        ? {
            sunset: normalizeAstroTime(
              date,
              readOptionalString(astro, "sunset"),
            ),
          }
        : {}),
    });
  }

  return result;
}

function readCondition(value: unknown) {
  const condition = readRecord(
    value,
    "WeatherAPI returned invalid condition data",
  );
  return readWeatherApiCondition(
    readRequiredNumber(condition, "code"),
    readRequiredString(condition, "text"),
  );
}

function targetQuery(target: WeatherTarget): string {
  return target.type === "place"
    ? target.query
    : `${target.latitude},${target.longitude}`;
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

function readUnitNumber(
  record: Record<string, unknown>,
  prefix: string,
  units: WeatherUnitSystem,
): number {
  return readRequiredNumber(
    record,
    `${prefix}_${units === "metric" ? metricSuffix(prefix) : imperialSuffix(prefix)}`,
  );
}

function readOptionalUnitNumber(
  record: Record<string, unknown>,
  prefix: string,
  units: WeatherUnitSystem,
): number | undefined {
  return readOptionalNumber(
    record,
    `${prefix}_${units === "metric" ? metricSuffix(prefix) : imperialSuffix(prefix)}`,
  );
}

function metricSuffix(prefix: string): string {
  if (
    [
      "temp",
      "feelslike",
      "mintemp",
      "maxtemp",
      "minfeelslike",
      "maxfeelslike",
    ].includes(prefix)
  )
    return "c";
  if (["wind", "gust", "maxwind"].includes(prefix)) return "kph";
  if (["precip", "totalprecip"].includes(prefix)) return "mm";
  if (prefix === "vis") return "km";
  throw new Error("unsupported WeatherAPI unit field");
}

function imperialSuffix(prefix: string): string {
  if (
    [
      "temp",
      "feelslike",
      "mintemp",
      "maxtemp",
      "minfeelslike",
      "maxfeelslike",
    ].includes(prefix)
  )
    return "f";
  if (["wind", "gust", "maxwind"].includes(prefix)) return "mph";
  if (["precip", "totalprecip"].includes(prefix)) return "in";
  if (prefix === "vis") return "miles";
  throw new Error("unsupported WeatherAPI unit field");
}

function normalizeLocalDateTime(value: string): string {
  return value.trim().replace(" ", "T");
}

function normalizeAstroTime(
  date: string,
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{1,2}):(\d{2})\s+(AM|PM)$/i.exec(value.trim());

  if (!match) return `${date} ${value}`;
  let hour = Number(match[1]);
  const minute = match[2];
  const period = match[3]?.toUpperCase();

  if (period === "AM" && hour === 12) hour = 0;
  if (period === "PM" && hour !== 12) hour += 12;
  return `${date}T${String(hour).padStart(2, "0")}:${minute}`;
}

function createWeatherApiError(payload: unknown, status: number): Error {
  const code = readWeatherApiErrorCode(payload);

  if (code === 1006) return new Error("weather location was not found");
  if (code === 2006 || status === 401)
    return new Error("WeatherAPI key is invalid");
  if (code === 2007) return new Error("WeatherAPI monthly quota was exceeded");
  if (code === 2008) return new Error("WeatherAPI key is disabled");
  if (code === 2009)
    return new Error("WeatherAPI plan does not permit this request");
  if (code === 9999 || status >= 500)
    return new Error("WeatherAPI service is unavailable");
  if (status === 429) return new Error("WeatherAPI request was rate limited");
  return new Error(`WeatherAPI request failed with status ${status}`);
}

function readWeatherApiErrorCode(payload: unknown): number | undefined {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("error" in payload)
  ) {
    return undefined;
  }

  const error = (payload as { error?: unknown }).error;

  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }

  const code = (error as { code?: unknown }).code;
  return typeof code === "number" ? code : undefined;
}

function readRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }

  return value as Record<string, unknown>;
}

function readArray(record: Record<string, unknown>, key: string): unknown[] {
  const value = record[key];

  if (!Array.isArray(value)) {
    throw new Error("WeatherAPI returned an invalid response");
  }

  return value;
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = record[key];

  if (typeof value !== "string" || !value.trim()) {
    throw new Error("WeatherAPI returned an invalid response");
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
    throw new Error("WeatherAPI returned an invalid response");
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

function readOptionalFlexibleNumber(
  record: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = record[key];

  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}
