import {
  newsCategories,
  newsProviders,
  newsSearchFields,
  newsSortValues,
} from "@src/services/news/index.ts";

import { outputOptions } from "../help/common.ts";
import type { CliCommandSpec, CliOptionSpec } from "../help/types.ts";

const newsCommonOptions: readonly CliOptionSpec[] = [
  {
    flags: ["--provider"],
    valueName: "provider",
    description: "Select the news provider",
    choices: newsProviders,
  },
  {
    flags: ["--limit"],
    valueName: "count",
    description: "Maximum number of articles from 1 to 100",
    defaultValue: "10",
  },
  {
    flags: ["--language"],
    valueName: "code",
    description:
      "Filter by a two-letter language code; overrides BLIP_NEWS_LANGUAGE",
  },
  {
    flags: ["--country"],
    valueName: "code",
    description:
      "Filter by a two-letter country code; overrides BLIP_NEWS_COUNTRY",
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

const newsSearchHelp: CliCommandSpec = {
  name: "search",
  summary: "Search news articles by keyword",
  usage: ["blip news search <query> [options]"],
  arguments: [
    {
      name: "query",
      description: "Keyword query, up to 200 characters",
    },
  ],
  options: [
    ...newsCommonOptions,
    {
      flags: ["--from"],
      valueName: "date",
      description:
        "Filter articles published at or after a date or ISO timestamp (GNews and Currents)",
    },
    {
      flags: ["--to"],
      valueName: "date",
      description:
        "Filter articles published at or before a date or ISO timestamp (GNews and Currents)",
    },
    {
      flags: ["--in"],
      valueName: "fields",
      description: "Search selected article fields (GNews only)",
      choices: newsSearchFields,
      notes: ["Comma-separate multiple fields."],
    },
    {
      flags: ["--sort"],
      valueName: "order",
      description: "Sort the search result (GNews only)",
      choices: newsSortValues,
    },
  ],
  examples: [
    {
      command:
        'blip news search "AI regulation" --from 2026-08-01 --to 2026-08-03 --in title,description',
    },
  ],
};

const newsHeadlinesHelp: CliCommandSpec = {
  name: "headlines",
  summary: "Get ranked top news headlines",
  usage: ["blip news headlines [options]"],
  options: [
    ...newsCommonOptions,
    {
      flags: ["--category"],
      valueName: "category",
      description: "Select the headline category",
      choices: newsCategories,
      defaultValue: "general",
    },
    {
      flags: ["--query"],
      valueName: "query",
      description: "Narrow headlines with a query (not supported by Currents)",
    },
  ],
  examples: [
    {
      command: "blip news headlines --category technology --country id",
    },
  ],
};

export const newsHelp: CliCommandSpec = {
  name: "news",
  summary: "Search news and retrieve ranked headlines",
  usage: ["blip news <command> [options]"],
  runnable: false,
  subcommands: [newsSearchHelp, newsHeadlinesHelp],
};
