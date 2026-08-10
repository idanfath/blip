import {
  defaultCrawlLimit,
  defaultMapLimit,
  fetchProviders,
} from "@src/services/fetch/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const cacheOptions: CliCommandSpec["options"] = [
  {
    flags: ["--fresh"],
    description: "Bypass the cache and refresh the stored result",
  },
];

const outputOptions: CliCommandSpec["options"] = [
  {
    flags: ["--json"],
    description: "Use normalized JSON instead of Markdown",
    notes: ["With --out, the path must use the .json extension"],
  },
  {
    flags: ["--out"],
    valueName: "path",
    description: "Write output to an explicit file",
    notes: [
      "Markdown output requires .md or .markdown",
      "JSON output requires --json and .json",
    ],
  },
  {
    flags: ["--force"],
    description: "Replace an existing output file",
    notes: ["Requires --out"],
  },
];

const contentOptions: CliCommandSpec["options"] = [
  {
    flags: ["--provider"],
    valueName: "provider",
    description: "Select the content provider",
    choices: fetchProviders,
  },
  {
    flags: ["--max-characters"],
    valueName: "count",
    description: "Limit Markdown content characters per page",
  },
  ...cacheOptions,
  ...outputOptions,
];

export const fetchHelp: CliCommandSpec = {
  name: "fetch",
  summary: "Fetch one known URL as clean Markdown or JSON",
  usage: ["blip fetch <url> [options]"],
  arguments: [
    {
      name: "url",
      description: "HTTP or HTTPS page URL",
    },
  ],
  options: contentOptions,
};

export const crawlHelp: CliCommandSpec = {
  name: "crawl",
  summary: "Fetch a root URL and discover linked subpages",
  usage: ["blip crawl <url> [options]"],
  arguments: [
    {
      name: "url",
      description: "HTTP or HTTPS root page URL",
    },
  ],
  options: [
    {
      flags: ["--limit"],
      valueName: "count",
      description: "Maximum discovered subpages from 1 to 100",
      defaultValue: String(defaultCrawlLimit),
    },
    {
      flags: ["--target"],
      valueName: "terms",
      description: "Prioritize comma-separated subpage terms",
      notes: ["Exa only; optional and may be repeated"],
    },
    ...contentOptions,
  ],
  notes: ["The root page is returned in addition to discovered subpages."],
};

export const mapHelp: CliCommandSpec = {
  name: "map",
  summary: "Discover linked URLs without fetching page content",
  usage: ["blip map <url> [options]"],
  arguments: [
    {
      name: "url",
      description: "HTTP or HTTPS root page URL",
    },
  ],
  options: [
    {
      flags: ["--limit"],
      valueName: "count",
      description: "Maximum discovered URLs from 1 to 100",
      defaultValue: String(defaultMapLimit),
    },
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select the map provider",
      choices: ["tavily"],
    },
    ...cacheOptions,
    ...outputOptions,
  ],
  notes: ["Tavily is the only implemented map provider."],
};
