import type { WeatherCondition, WeatherConditionCategory } from "./types.ts";

const wmoText: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snowfall",
  73: "Moderate snowfall",
  75: "Heavy snowfall",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

export function readWmoCondition(code: number): WeatherCondition {
  return {
    category: readWmoCategory(code),
    providerCode: code,
    text: wmoText[code] ?? "Unknown weather condition",
  };
}

export function readWeatherApiCondition(
  code: number,
  text: string,
): WeatherCondition {
  return {
    category: categorizeWeatherApiText(text),
    providerCode: code,
    text,
  };
}

function readWmoCategory(code: number): WeatherConditionCategory {
  if (code === 0) return "clear";
  if (code >= 1 && code <= 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 55) return "drizzle";
  if (code === 56 || code === 57 || code === 66 || code === 67) {
    return "freezing-rain";
  }
  if (code >= 61 && code <= 65) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "showers";
  if (code === 85 || code === 86) return "snow";
  if (code >= 95 && code <= 99) return "thunderstorm";
  return "unknown";
}

function categorizeWeatherApiText(text: string): WeatherConditionCategory {
  const value = text.toLowerCase();

  if (value.includes("thunder")) return "thunderstorm";
  if (value.includes("freezing rain") || value.includes("freezing drizzle")) {
    return "freezing-rain";
  }
  if (value.includes("ice pellet") || value.includes("sleet")) return "sleet";
  if (value.includes("snow") || value.includes("blizzard")) return "snow";
  if (value.includes("drizzle")) return "drizzle";
  if (value.includes("shower")) return "showers";
  if (value.includes("rain")) return "rain";
  if (value.includes("fog") || value.includes("mist")) return "fog";
  if (value.includes("haze") || value.includes("pollution")) return "haze";
  if (value.includes("smoke") || value.includes("volcanic ash")) return "smoke";
  if (value.includes("dust") || value.includes("sand")) return "dust";
  if (value.includes("cloud") || value.includes("overcast")) return "cloudy";
  if (value.includes("sunny") || value.includes("clear")) return "clear";
  return "unknown";
}
