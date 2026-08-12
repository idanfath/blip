import {
  llamaParseTiers,
  parserProviders,
} from "@src/services/parser/index.ts";

import { parseOutputFormats } from "./parse.ts";
import type { CliCommandSpec } from "../help/types.ts";

export const parseHelp: CliCommandSpec = {
  name: "parse",
  summary: "Parse document-like files into Markdown, text, or structured JSON",
  usage: ["blip parse <file> [options]"],
  arguments: [{ name: "file", description: "Local file to parse" }],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select the parser provider",
      choices: parserProviders,
    },
    {
      flags: ["--format"],
      valueName: "format",
      description: "Choose terminal or file output representation",
      choices: parseOutputFormats,
      defaultValue: "markdown",
    },
    {
      flags: ["--pages"],
      valueName: "selection",
      description: "Parse selected 1-based pages, for example 1,3,5-8",
    },
    {
      flags: ["--tier"],
      valueName: "tier",
      description: "Select the LlamaParse processing tier",
      choices: llamaParseTiers,
      defaultValue: "fast",
    },
    {
      flags: ["--version"],
      valueName: "version",
      description: "Use latest or pin a LlamaParse parser version",
      defaultValue: "latest",
    },
    {
      flags: ["--prompt"],
      valueName: "text",
      description: "Custom parser instructions for AI-powered tiers",
      notes: ["Requires a non-fast tier"],
    },
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write output to .md, .txt, or .json based on --format",
    },
    {
      flags: ["--force"],
      description: "Replace an existing explicit output file",
      notes: ["Requires --out"],
    },
  ],
  notes: [
    "Markdown is the default CLI projection, but JSON contains normalized page and item structure.",
    "The fast tier is the default to avoid unexpected AI parsing cost.",
    "Files are uploaded to the selected remote parser provider.",
  ],
  examples: [
    { command: "blip parse report.pdf" },
    { command: "blip parse report.pdf --format json --pages 1-5" },
    {
      command:
        'blip parse contract.pdf --tier agentic --prompt "Preserve clause numbering" --out contract.md',
    },
  ],
};
