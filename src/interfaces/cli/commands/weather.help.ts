import {
  weatherProviders,
  weatherUnitSystems,
} from "@src/services/weather/index.ts";

import { outputOptions } from "../help/common.ts";
import type { CliCommandSpec, CliOptionSpec } from "../help/types.ts";

const commonOptions: readonly CliOptionSpec[] = [
  {
    flags: ["--provider"],
    valueName: "provider",
    description: "Select the weather provider",
    choices: weatherProviders,
  },
  {
    flags: ["--units"],
    valueName: "system",
    description: "Select metric or imperial units",
    choices: weatherUnitSystems,
    defaultValue: "metric",
  },
  {
    flags: ["--latitude"],
    valueName: "degrees",
    description:
      "Target latitude; requires --longitude and no location argument",
  },
  {
    flags: ["--longitude"],
    valueName: "degrees",
    description:
      "Target longitude; requires --latitude and no location argument",
  },
  {
    flags: ["--fresh"],
    description: "Bypass the cache and refresh the stored result",
  },
  {
    flags: ["--json"],
    description: "Print the normalized result as JSON",
  },
  ...outputOptions,
];

const currentHelp: CliCommandSpec = {
  name: "current",
  summary: "Get current weather conditions",
  usage: [
    "blip weather current [location] [options]",
    "blip weather current --latitude <degrees> --longitude <degrees> [options]",
  ],
  arguments: [
    {
      name: "location",
      description: "Place query; omitted uses BLIP_WEATHER_LOCATION",
      required: false,
    },
  ],
  options: commonOptions,
};

const hourlyHelp: CliCommandSpec = {
  name: "hourly",
  summary: "Get the upcoming hourly forecast",
  usage: [
    "blip weather hourly [location] [options]",
    "blip weather hourly --latitude <degrees> --longitude <degrees> [options]",
  ],
  arguments: currentHelp.arguments,
  options: [
    ...commonOptions,
    {
      flags: ["--hours"],
      valueName: "count",
      description: "Upcoming forecast hours from 1 to 168",
      defaultValue: "24",
    },
  ],
};

const forecastHelp: CliCommandSpec = {
  name: "forecast",
  summary: "Get current conditions and a daily forecast",
  usage: [
    "blip weather forecast [location] [options]",
    "blip weather forecast --latitude <degrees> --longitude <degrees> [options]",
  ],
  arguments: currentHelp.arguments,
  options: [
    ...commonOptions,
    {
      flags: ["--days"],
      valueName: "count",
      description: "Forecast days from 1 to 14",
      defaultValue: "3",
    },
  ],
};

export const weatherHelp: CliCommandSpec = {
  name: "weather",
  summary: "Get current, hourly, and daily weather forecasts",
  usage: ["blip weather <command> [options]"],
  runnable: false,
  subcommands: [currentHelp, hourlyHelp, forecastHelp],
};
