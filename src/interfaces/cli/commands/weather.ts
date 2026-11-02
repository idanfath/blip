import { createBlip } from "@src/bootstrap.ts";
import {
  weatherProviders,
  weatherUnitSystems,
  type WeatherCurrentRequest,
  type WeatherForecastRequest,
  type WeatherHourlyRequest,
  type WeatherProvider,
  type WeatherResult,
  type WeatherTarget,
  type WeatherUnitSystem,
} from "@src/services/weather/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedWeatherCommand =
  | { operation: "current"; request: WeatherCurrentRequest; json: boolean }
  | { operation: "hourly"; request: WeatherHourlyRequest; json: boolean }
  | { operation: "forecast"; request: WeatherForecastRequest; json: boolean };

export async function runWeather(args: readonly string[]): Promise<number> {
  const command = parseWeatherCommand(args);
  const weather = createBlip().weather;
  const result =
    command.operation === "current"
      ? await weather.current(command.request)
      : command.operation === "hourly"
        ? await weather.hourly(command.request)
        : await weather.forecast(command.request);

  if (result.outputPath) {
    console.log(`weather ${result.operation} result written`);
    console.log(`  path: ${result.outputPath}`);
    return 0;
  }

  process.stdout.write(
    command.json ? formatWeatherJson(result) : formatWeatherResult(result),
  );
  return 0;
}

export function parseWeatherCommand(
  args: readonly string[],
): ParsedWeatherCommand {
  const operation = args[0];

  if (
    operation !== "current" &&
    operation !== "hourly" &&
    operation !== "forecast"
  ) {
    if (!operation) {
      throw new CliUsageError(
        "weather operation is required: current, hourly, or forecast",
      );
    }

    throw new CliUsageError(`unknown weather operation: ${operation}`);
  }

  const values = args.slice(1);
  const place =
    values[0] && !values[0].startsWith("--") ? values[0] : undefined;
  let provider: WeatherProvider | undefined;
  let units: WeatherUnitSystem | undefined;
  let latitude: number | undefined;
  let longitude: number | undefined;
  let hours: number | undefined;
  let days: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let fresh = false;
  let json = false;
  const startIndex = place === undefined ? 0 : 1;

  for (let index = startIndex; index < values.length; index += 1) {
    const option = values[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(values, ++index, option));
      continue;
    }

    if (option === "--units") {
      units = readUnits(readOptionValue(values, ++index, option));
      continue;
    }

    if (option === "--latitude") {
      latitude = readCoordinate(
        readOptionValue(values, ++index, option),
        option,
        -90,
        90,
      );
      continue;
    }

    if (option === "--longitude") {
      longitude = readCoordinate(
        readOptionValue(values, ++index, option),
        option,
        -180,
        180,
      );
      continue;
    }

    if (option === "--hours" && operation === "hourly") {
      hours = readInteger(
        readOptionValue(values, ++index, option),
        option,
        1,
        168,
      );
      continue;
    }

    if (option === "--days" && operation === "forecast") {
      days = readInteger(
        readOptionValue(values, ++index, option),
        option,
        1,
        14,
      );
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(values, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  const target = createTarget(place, latitude, longitude);

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  const common = {
    target,
    provider,
    units,
    outputPath,
    overwrite,
    fresh,
  };

  if (operation === "current") {
    return { operation, request: common, json };
  }

  if (operation === "hourly") {
    return { operation, request: { ...common, hours }, json };
  }

  return { operation, request: { ...common, days }, json };
}

export function formatWeatherResult(result: WeatherResult): string {
  const lines = [
    `weather ${result.operation} (${result.provider})`,
    `location: ${formatLocation(result)}`,
    `timezone: ${sanitizeTerminalText(result.location.timezone)}`,
    "",
  ];

  appendCurrent(lines, result);

  if (result.operation === "hourly") {
    lines.push("", `next ${result.hours.length} hours`);

    for (const hour of result.hours) {
      const chance =
        hour.precipitationProbability === undefined
          ? ""
          : ` | rain ${hour.precipitationProbability}%`;
      lines.push(
        `${sanitizeTerminalText(hour.validAt)} | ${formatNumber(hour.temperature)}${result.units.temperature} | ${sanitizeTerminalText(hour.condition.text)}${chance}`,
      );
    }
  }

  if (result.operation === "forecast") {
    lines.push("", `${result.days.length}-day forecast`);

    for (const day of result.days) {
      const chance =
        day.precipitationProbabilityMax === undefined
          ? ""
          : ` | rain ${day.precipitationProbabilityMax}%`;
      lines.push(
        `${day.date} | ${formatNumber(day.temperatureMin)}–${formatNumber(day.temperatureMax)}${result.units.temperature} | ${sanitizeTerminalText(day.condition.text)}${chance}`,
      );
    }
  }

  lines.push(
    "",
    `source: ${sanitizeTerminalText(result.source.attribution ?? result.source.name)}`,
    `note: ${sanitizeTerminalText(result.disclaimer)}`,
  );
  return `${lines.join("\n")}\n`;
}

export function formatWeatherJson(result: WeatherResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

function appendCurrent(lines: string[], result: WeatherResult): void {
  const current = result.current;
  lines.push(
    `now: ${formatNumber(current.temperature)}${result.units.temperature}, feels like ${formatNumber(current.apparentTemperature)}${result.units.temperature}`,
    `condition: ${sanitizeTerminalText(current.condition.text)}`,
    `humidity: ${formatNumber(current.humidityPercent)}%`,
    `precipitation: ${formatNumber(current.precipitation)} ${result.units.precipitation}`,
    `wind: ${formatNumber(current.windSpeed)} ${result.units.windSpeed} at ${formatNumber(current.windDirectionDegrees)}°`,
    `valid at: ${sanitizeTerminalText(current.validAt)}`,
  );
}

function createTarget(
  place: string | undefined,
  latitude: number | undefined,
  longitude: number | undefined,
): WeatherTarget | undefined {
  const hasCoordinates = latitude !== undefined || longitude !== undefined;

  if (place && hasCoordinates) {
    throw new CliUsageError(
      "weather location and coordinate options cannot be used together",
    );
  }

  if (place) {
    return { type: "place", query: place };
  }

  if (latitude === undefined && longitude === undefined) {
    return undefined;
  }

  if (latitude === undefined || longitude === undefined) {
    throw new CliUsageError("both --latitude and --longitude are required");
  }

  return { type: "coordinates", latitude, longitude };
}

function readProvider(value: string): WeatherProvider {
  if (!(weatherProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown weather provider: ${value}`);
  }

  return value as WeatherProvider;
}

function readUnits(value: string): WeatherUnitSystem {
  if (!(weatherUnitSystems as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--units must be one of: ${weatherUnitSystems.join(", ")}`,
    );
  }

  return value as WeatherUnitSystem;
}

function readCoordinate(
  value: string,
  option: string,
  minimum: number,
  maximum: number,
): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    throw new CliUsageError(`${option} must be from ${minimum} to ${maximum}`);
  }

  return parsed;
}

function readInteger(
  value: string,
  option: string,
  minimum: number,
  maximum: number,
): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new CliUsageError(
      `${option} must be an integer from ${minimum} to ${maximum}`,
    );
  }

  return parsed;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function formatLocation(result: WeatherResult): string {
  const values = [result.location.name];
  if (result.location.region) values.push(result.location.region);
  if (result.location.country) values.push(result.location.country);
  return sanitizeTerminalText(values.join(", "));
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function sanitizeTerminalText(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
