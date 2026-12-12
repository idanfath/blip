import {
  readThroughCache,
  type ResultCache,
} from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import { defaultWeatherCacheTtlMs } from "./config.ts";
import type {
  ProviderWeatherCurrentRequest,
  ProviderWeatherForecastRequest,
  ProviderWeatherHourlyRequest,
  WeatherCapability,
  WeatherCurrentOperationResult,
  WeatherCurrentRequest,
  WeatherForecastOperationResult,
  WeatherForecastRequest,
  WeatherHourlyOperationResult,
  WeatherHourlyRequest,
  WeatherProvider,
  WeatherResult,
  WeatherTarget,
} from "./types.ts";
import {
  validateWeatherCurrentRequest,
  validateWeatherForecastRequest,
  validateWeatherHourlyRequest,
} from "./validation.ts";

type WeatherServiceOptions = {
  defaultProvider?: WeatherProvider;
  defaultLocation?: string;
  outputWriter?: typeof writeOutputFile;
  cache?: ResultCache;
  cacheTtlMs?: number;
};

const WEATHER_CURRENT_CACHE_NAMESPACE = "weather-current:v1";
const WEATHER_HOURLY_CACHE_NAMESPACE = "weather-hourly:v1";
const WEATHER_FORECAST_CACHE_NAMESPACE = "weather-forecast:v1";

export class WeatherService {
  readonly defaultProvider?: WeatherProvider;
  readonly defaultLocation?: string;
  private readonly outputWriter: typeof writeOutputFile;
  private readonly cache?: ResultCache;
  private readonly cacheTtlMs: number;

  constructor(
    readonly openMeteo: WeatherCapability,
    readonly weatherApi: WeatherCapability,
    ...args:
      | [options: WeatherServiceOptions]
      | [
          providerOrOptions?: WeatherProvider,
          defaultLocation?: string,
          outputWriter?: typeof writeOutputFile,
          cacheOptions?: Pick<WeatherServiceOptions, "cache" | "cacheTtlMs">,
        ]
  ) {
    const [providerOrOptions, defaultLocation, outputWriter, cacheOptions] =
      args;
    if (typeof providerOrOptions === "object" && args.length > 1) {
      throw new TypeError("cannot mix named and positional service options");
    }
    const options =
      typeof providerOrOptions === "object"
        ? providerOrOptions
        : {
            ...cacheOptions,
            defaultProvider: providerOrOptions,
            defaultLocation,
            outputWriter,
          };
    this.defaultProvider = options.defaultProvider;
    this.defaultLocation = options.defaultLocation;
    this.outputWriter = options.outputWriter ?? writeOutputFile;
    this.cache = options.cache;
    this.cacheTtlMs = options.cacheTtlMs ?? defaultWeatherCacheTtlMs;

    if (!Number.isSafeInteger(this.cacheTtlMs) || this.cacheTtlMs < 1) {
      throw new TypeError("weather cache TTL must be a positive integer");
    }
  }

  async current(
    request: WeatherCurrentRequest,
  ): Promise<WeatherCurrentOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectWeatherProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.weatherApi.config.apiKey?.trim()),
    );
    const providerRequest = validateWeatherCurrentRequest({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      signal: request.signal,
    });
    const result = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
      WEATHER_CURRENT_CACHE_NAMESPACE,
      createWeatherCacheKey(provider, providerRequest),
      request.fresh,
      () => this.capability(provider).current(providerRequest),
    );
    return await this.finish(result, outputPath, request.overwrite === true);
  }

  async hourly(
    request: WeatherHourlyRequest,
  ): Promise<WeatherHourlyOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectWeatherProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.weatherApi.config.apiKey?.trim()),
    );
    const providerRequest = validateWeatherHourlyRequest({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      hours: request.hours,
      signal: request.signal,
    });
    const result = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
      WEATHER_HOURLY_CACHE_NAMESPACE,
      createWeatherCacheKey(provider, providerRequest),
      request.fresh,
      () => this.capability(provider).hourly(providerRequest),
    );
    return await this.finish(result, outputPath, request.overwrite === true);
  }

  async forecast(
    request: WeatherForecastRequest,
  ): Promise<WeatherForecastOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectWeatherProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.weatherApi.config.apiKey?.trim()),
    );
    const providerRequest = validateWeatherForecastRequest({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      days: request.days,
      signal: request.signal,
    });
    const result = await readThroughCache(
      this.cache,
      this.cacheTtlMs,
      WEATHER_FORECAST_CACHE_NAMESPACE,
      createWeatherCacheKey(provider, providerRequest),
      request.fresh,
      () => this.capability(provider).forecast(providerRequest),
    );
    return await this.finish(result, outputPath, request.overwrite === true);
  }

  private capability(provider: WeatherProvider): WeatherCapability {
    return provider === "open-meteo" ? this.openMeteo : this.weatherApi;
  }

  private async finish<T extends WeatherResult>(
    result: T,
    outputPath: string | undefined,
    overwrite: boolean,
  ): Promise<T & { outputPath?: string }> {
    if (outputPath === undefined) return result;

    try {
      await this.outputWriter(
        outputPath,
        `${JSON.stringify(result, null, 2)}\n`,
        { overwrite },
      );
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`weather output file already exists: ${outputPath}`);
      }

      throw error;
    }

    return { ...result, outputPath };
  }
}

function createWeatherCacheKey(
  provider: WeatherProvider,
  request:
    | ProviderWeatherCurrentRequest
    | ProviderWeatherHourlyRequest
    | ProviderWeatherForecastRequest,
): string {
  const target =
    request.target.type === "place"
      ? ["place", request.target.query]
      : ["coordinates", request.target.latitude, request.target.longitude];
  const range =
    "hours" in request
      ? request.hours
      : "days" in request
        ? request.days
        : null;

  return JSON.stringify([provider, target, request.units, range]);
}

export function selectWeatherProvider(
  requested: WeatherProvider | undefined,
  defaultProvider: WeatherProvider | undefined,
  weatherApiConfigured: boolean,
): WeatherProvider {
  const selected = requested ?? defaultProvider ?? "open-meteo";

  if (selected === "weatherapi" && !weatherApiConfigured) {
    throw new Error("weather provider is not configured: weatherapi");
  }

  return selected;
}

export function resolveWeatherTarget(
  requested: WeatherTarget | undefined,
  defaultLocation: string | undefined,
): WeatherTarget {
  if (requested) {
    return requested;
  }

  const location = defaultLocation?.trim();

  if (location) {
    return { type: "place", query: location };
  }

  throw new Error(
    "weather location is required; provide a target or configure BLIP_WEATHER_LOCATION",
  );
}

function validateOptionalOutputPath(value: string | undefined) {
  if (value === undefined) return undefined;
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("weather output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== ".json") {
    throw new TypeError("weather output path must use the .json extension");
  }

  return resolve(outputPath);
}
