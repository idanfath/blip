import { searchProviders } from "@src/services/search/index.ts";

import { outputOptions } from "../help/common.ts";
import type { CliCommandSpec } from "../help/types.ts";

export const searchHelp: CliCommandSpec = {
  name: "search",
  summary: "Search the web through Serper or Tavily",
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
      flags: ["--json"],
      description: "Print the normalized result as JSON",
      notes: ["Cannot be combined with --out"],
    },
    ...outputOptions,
  ],
};
