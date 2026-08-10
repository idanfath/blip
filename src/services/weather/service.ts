import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import type {
  ProviderWeatherCurrentRequest,
  ProviderWeatherForecastRequest,
  ProviderWeatherHourlyRequest,
  WeatherCurrentOperationResult,
  WeatherCurrentRequest,
  WeatherCurrentResult,
  WeatherForecastOperationResult,
  WeatherForecastRequest,
  WeatherForecastResult,
  WeatherHourlyOperationResult,
  WeatherHourlyRequest,
  WeatherHourlyResult,
  WeatherProvider,
  WeatherResult,
  WeatherTarget,
} from "./types.ts";

type WeatherCapability = {
  readonly config: { readonly apiKey?: string };
  current(
    request: ProviderWeatherCurrentRequest,
  ): Promise<WeatherCurrentResult>;
  hourly(request: ProviderWeatherHourlyRequest): Promise<WeatherHourlyResult>;
  forecast(
    request: ProviderWeatherForecastRequest,
  ): Promise<WeatherForecastResult>;
};

type OutputWriter = (
  path: string,
  contents: string | Uint8Array,
  options?: WriteOutputFileOptions,
) => Promise<void>;

export class WeatherService {
  constructor(
    readonly openMeteo: WeatherCapability,
    readonly weatherApi: WeatherCapability,
    readonly defaultProvider?: WeatherProvider,
    readonly defaultLocation?: string,
    private readonly outputWriter: OutputWriter = writeOutputFile,
  ) {}

  async current(
    request: WeatherCurrentRequest,
  ): Promise<WeatherCurrentOperationResult> {
    const outputPath = validateOptionalOutputPath(request.outputPath);
    const provider = selectWeatherProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.weatherApi.config.apiKey?.trim()),
    );
    const result = await this.capability(provider).current({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      signal: request.signal,
    });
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
    const result = await this.capability(provider).hourly({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      hours: request.hours,
      signal: request.signal,
    });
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
    const result = await this.capability(provider).forecast({
      target: resolveWeatherTarget(request.target, this.defaultLocation),
      units: request.units,
      days: request.days,
      signal: request.signal,
    });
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
