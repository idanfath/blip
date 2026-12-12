import { trimNonEmptyString } from "@src/shared/strings/read-non-empty-string.ts";

import type { WeatherUnits, WeatherUnitSystem } from "../types.ts";

export function weatherUnits(units: WeatherUnitSystem): WeatherUnits {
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

export function readRecord(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }

  return value as Record<string, unknown>;
}

export function readOptionalNumber(
  record: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function readOptionalString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  return trimNonEmptyString(record[key]);
}
