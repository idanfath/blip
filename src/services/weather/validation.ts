import type {
  ProviderWeatherCurrentRequest,
  ProviderWeatherForecastRequest,
  ProviderWeatherHourlyRequest,
  WeatherTarget,
  WeatherUnitSystem,
} from "./types.ts";

export function validateWeatherCurrentRequest(
  request: ProviderWeatherCurrentRequest,
) {
  return {
    target: readTarget(request.target),
    units: readUnits(request.units),
    signal: request.signal,
  };
}

export function validateWeatherHourlyRequest(
  request: ProviderWeatherHourlyRequest,
) {
  return {
    target: readTarget(request.target),
    units: readUnits(request.units),
    hours: readHours(request.hours),
    signal: request.signal,
  };
}

export function validateWeatherForecastRequest(
  request: ProviderWeatherForecastRequest,
) {
  return {
    target: readTarget(request.target),
    units: readUnits(request.units),
    days: readDays(request.days),
    signal: request.signal,
  };
}

function readTarget(target: WeatherTarget): WeatherTarget {
  if (target.type === "place") {
    const query = target.query.trim();

    if (!query) {
      throw new TypeError("weather location query must not be empty");
    }

    if (query.length > 200) {
      throw new TypeError(
        "weather location query must not exceed 200 characters",
      );
    }

    return { type: "place", query };
  }

  if (
    !Number.isFinite(target.latitude) ||
    target.latitude < -90 ||
    target.latitude > 90
  ) {
    throw new TypeError("weather latitude must be from -90 to 90");
  }

  if (
    !Number.isFinite(target.longitude) ||
    target.longitude < -180 ||
    target.longitude > 180
  ) {
    throw new TypeError("weather longitude must be from -180 to 180");
  }

  return {
    type: "coordinates",
    latitude: target.latitude,
    longitude: target.longitude,
  };
}

function readUnits(value: WeatherUnitSystem | undefined): WeatherUnitSystem {
  if (value === undefined) {
    return "metric";
  }

  if (value !== "metric" && value !== "imperial") {
    throw new TypeError("weather units must be metric or imperial");
  }

  return value;
}

function readHours(value: number | undefined): number {
  if (value === undefined) {
    return 24;
  }

  if (!Number.isInteger(value) || value < 1 || value > 168) {
    throw new TypeError("weather hours must be an integer from 1 to 168");
  }

  return value;
}

function readDays(value: number | undefined): number {
  if (value === undefined) {
    return 3;
  }

  if (!Number.isInteger(value) || value < 1 || value > 14) {
    throw new TypeError("weather days must be an integer from 1 to 14");
  }

  return value;
}
