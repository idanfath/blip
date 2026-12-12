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
      defaultValue: "agentic",
      notes: ["Requires --provider llamaparse"],
    },
    {
      flags: ["--version"],
      valueName: "version",
      description: "Use latest or pin a LlamaParse parser version",
      defaultValue: "latest",
      notes: ["Requires --provider llamaparse"],
    },
    {
      flags: ["--prompt"],
      valueName: "text",
      description: "Custom parser instructions for AI-powered tiers",
      notes: ["Requires --provider llamaparse and a non-fast tier"],
    },
    {
      flags: ["--orientation-classify"],
      description: "Enable PaddleOCR document orientation classification",
      defaultValue: "false",
      notes: ["Requires --provider paddleocr"],
    },
    {
      flags: ["--unwarp"],
      description: "Enable PaddleOCR document distortion unwarping",
      defaultValue: "false",
      notes: ["Requires --provider paddleocr"],
    },
    {
      flags: ["--chart-recognition"],
      description: "Enable PaddleOCR chart recognition",
      defaultValue: "false",
      notes: ["Requires --provider paddleocr"],
    },
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write output to .md, .txt, or .json based on --format",
    },
    {
      flags: ["--images"],
      valueName: "directory",
      description: "Save embedded raster images to a directory",
      notes: [
        "Requires --out and Markdown or JSON output",
        "Use a directory separate from the output file",
        "LlamaParse requires a non-fast tier",
      ],
    },
    {
      flags: ["--force"],
      description: "Replace explicit output and extracted image files",
      notes: ["Requires --out"],
    },
  ],
  notes: [
    "Markdown is the default CLI projection, but JSON contains normalized page and item structure.",
    "The agentic tier is the default because Markdown requires a non-fast tier.",
    "The fast tier supports text and JSON output without embedded image extraction.",
    "LlamaParse and PaddleOCR upload files remotely; MarkItDown runs locally.",
    "PaddleOCR uses PaddleOCR-VL-1.6 (BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN) for PDF and image files.",
    "MarkItDown does not support page selection or embedded-image extraction.",
  ],
  examples: [
    { command: "blip parse report.pdf" },
    { command: "blip parse report.pdf --format json --pages 1-5" },
    {
      command: "blip parse report.pdf --out report.md --images report-images",
    },
    {
      command:
        'blip parse contract.pdf --provider llamaparse --tier agentic --prompt "Preserve clause numbering" --out contract.md',
    },
    {
      command:
        "blip parse scan.pdf --provider paddleocr --orientation-classify --unwarp --out scan.md --images scan-images",
    },
    {
      command: "blip parse report.docx --provider markitdown --out report.md",
    },
  ],
};
