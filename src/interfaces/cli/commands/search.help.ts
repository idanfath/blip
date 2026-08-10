import {
  exaSearchCategories,
  exaSearchTypes,
  searchProviders,
} from "@src/services/search/index.ts";

import { outputOptions } from "../help/common.ts";
import type { CliCommandSpec } from "../help/types.ts";

export const searchHelp: CliCommandSpec = {
  name: "search",
  summary: "Search the web through Serper, Tavily, or Exa",
  usage: ["blip search <query> [options]"],
  arguments: [
    {
      name: "query",
      description: "Web search query",
    },
  ],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select the search provider",
      choices: searchProviders,
    },
    {
      flags: ["--limit"],
      valueName: "count",
      description: "Maximum number of results from 1 to 20",
      defaultValue: "5",
    },
    {
      flags: ["--type"],
      valueName: "type",
      description: "Select Exa latency and quality mode",
      choices: exaSearchTypes,
      defaultValue: "auto",
      notes: ["Requires --provider exa"],
    },
    {
      flags: ["--category"],
      valueName: "category",
      description: "Focus Exa on a specialized content category",
      choices: exaSearchCategories,
      notes: ["Requires --provider exa"],
    },
    {
      flags: ["--country"],
      valueName: "code",
      description: "Bias Exa results toward a two-letter country code",
      notes: [
        "Requires --provider exa",
        "This is a location bias, not a strict filter",
      ],
    },
    {
      flags: ["--fresh"],
      description: "Bypass the cache and refresh the stored result",
    },
    {
      flags: ["--json"],
      description: "Print the normalized result as JSON",
      notes: ["Cannot be combined with --out"],
    },
    ...outputOptions,
  ],
};
