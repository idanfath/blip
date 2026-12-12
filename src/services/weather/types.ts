export const weatherProviders = ["open-meteo", "weatherapi"] as const;
export type WeatherProvider = (typeof weatherProviders)[number];

export const weatherUnitSystems = ["metric", "imperial"] as const;
export type WeatherUnitSystem = (typeof weatherUnitSystems)[number];

export type WeatherTarget =
  | {
      type: "place";
      query: string;
    }
  | {
      type: "coordinates";
      latitude: number;
      longitude: number;
    };

export type ProviderWeatherRequest = {
  target: WeatherTarget;
  units?: WeatherUnitSystem;
  signal?: AbortSignal;
};

export type ProviderWeatherCurrentRequest = ProviderWeatherRequest;

export type ProviderWeatherHourlyRequest = ProviderWeatherRequest & {
  hours?: number;
};

export type ProviderWeatherForecastRequest = ProviderWeatherRequest & {
  days?: number;
};

export type WeatherRequest = {
  target?: WeatherTarget;
  units?: WeatherUnitSystem;
  fresh?: boolean;
  signal?: AbortSignal;
  provider?: WeatherProvider;
  outputPath?: string;
  overwrite?: boolean;
};

export type WeatherCurrentRequest = WeatherRequest;

export type WeatherHourlyRequest = WeatherRequest & {
  hours?: number;
};

export type WeatherForecastRequest = WeatherRequest & {
  days?: number;
};

export type WeatherConditionCategory =
  | "clear"
  | "cloudy"
  | "fog"
  | "haze"
  | "drizzle"
  | "rain"
  | "freezing-rain"
  | "sleet"
  | "snow"
  | "showers"
  | "thunderstorm"
  | "dust"
  | "smoke"
  | "unknown";

export type WeatherCondition = {
  category: WeatherConditionCategory;
  providerCode: number;
  text: string;
};

export type WeatherLocation = {
  name: string;
  region?: string;
  country?: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export type WeatherUnits = {
  temperature: "°C" | "°F";
  precipitation: "mm" | "in";
  windSpeed: "km/h" | "mph";
  visibility: "km" | "mi";
};

export type WeatherCurrent = {
  validAt: string;
  condition: WeatherCondition;
  temperature: number;
  apparentTemperature: number;
  humidityPercent: number;
  precipitation: number;
  cloudCoverPercent: number;
  windSpeed: number;
  windDirectionDegrees: number;
  windGust?: number;
  visibility?: number;
  isDay: boolean;
};

export type WeatherHour = WeatherCurrent & {
  precipitationProbability?: number;
};

export type WeatherDay = {
  date: string;
  condition: WeatherCondition;
  temperatureMin: number;
  temperatureMax: number;
  apparentTemperatureMin?: number;
  apparentTemperatureMax?: number;
  precipitationTotal: number;
  precipitationProbabilityMax?: number;
  windSpeedMax: number;
  windGustMax?: number;
  sunrise?: string;
  sunset?: string;
};

export type WeatherSource = {
  name: string;
  attribution?: string;
  license?: string;
};

export type WeatherResultBase = {
  provider: WeatherProvider;
  location: WeatherLocation;
  units: WeatherUnits;
  source: WeatherSource;
  disclaimer: string;
};

export type WeatherCurrentResult = WeatherResultBase & {
  operation: "current";
  current: WeatherCurrent;
};

export type WeatherHourlyResult = WeatherResultBase & {
  operation: "hourly";
  current: WeatherCurrent;
  hours: WeatherHour[];
};

export type WeatherForecastResult = WeatherResultBase & {
  operation: "forecast";
  current: WeatherCurrent;
  days: WeatherDay[];
};

export type WeatherResult =
  | WeatherCurrentResult
  | WeatherHourlyResult
  | WeatherForecastResult;

export type WeatherCurrentOperationResult = WeatherCurrentResult & {
  outputPath?: string;
};

export type WeatherHourlyOperationResult = WeatherHourlyResult & {
  outputPath?: string;
};

export type WeatherForecastOperationResult = WeatherForecastResult & {
  outputPath?: string;
};

export type WeatherCapability = {
  readonly config: { readonly apiKey?: string };
  current(
    request: ProviderWeatherCurrentRequest,
  ): Promise<WeatherCurrentResult>;
  hourly(request: ProviderWeatherHourlyRequest): Promise<WeatherHourlyResult>;
  forecast(
    request: ProviderWeatherForecastRequest,
  ): Promise<WeatherForecastResult>;
};
