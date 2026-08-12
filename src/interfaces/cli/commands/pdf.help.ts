import { documentCompressionLevels } from "@src/services/document-processor/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const outputOptions = [
  {
    flags: ["--out"],
    valueName: "path",
    description: "Write to an explicit .pdf path",
  },
  {
    flags: ["--force"],
    description: "Replace an existing explicit output file",
    notes: ["Requires --out"],
  },
  {
    flags: ["--replace"],
    description: "Replace the source PDF after successful processing",
    notes: ["Cannot be combined with --out"],
  },
] satisfies NonNullable<CliCommandSpec["options"]>;

const compressHelp: CliCommandSpec = {
  name: "compress",
  summary: "Compress a PDF with Ghostscript image downsampling",
  usage: ["blip pdf compress <file.pdf> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--level"],
      valueName: "level",
      description: "Select the compression level",
      choices: documentCompressionLevels,
      defaultValue: "balanced",
    },
    ...outputOptions,
  ],
  notes: [
    "Compression commits output only when Ghostscript produces a smaller valid PDF.",
    "Levels use Blip-owned image downsampling settings instead of Ghostscript PDFSETTINGS presets.",
  ],
  examples: [
    { command: "blip pdf compress report.pdf" },
    { command: "blip pdf compress scan.pdf --level strong --replace" },
  ],
};

const mergeHelp: CliCommandSpec = {
  name: "merge",
  summary: "Merge two or more PDFs with pdfcpu",
  usage: ["blip pdf merge <file.pdf> <file.pdf>... --out <file.pdf> [options]"],
  arguments: [
    {
      name: "file.pdf...",
      description: "Two or more source PDF paths in merge order",
      required: true,
    },
  ],
  options: [
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write the merged PDF to this path (required)",
    },
    {
      flags: ["--force"],
      description: "Replace an existing explicit output file",
    },
  ],
  examples: [{ command: "blip pdf merge cover.pdf body.pdf --out report.pdf" }],
};

const splitHelp: CliCommandSpec = {
  name: "split",
  summary: "Split a PDF into fixed page spans with pdfcpu",
  usage: ["blip pdf split <file.pdf> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Write split PDFs into this new directory",
    },
    {
      flags: ["--span"],
      valueName: "pages",
      description: "Pages per output PDF",
      defaultValue: "1",
    },
  ],
  notes: [
    "The output directory must not already exist.",
    "Without --dir, output goes to <source-name>-split beside the source.",
  ],
  examples: [
    { command: "blip pdf split report.pdf" },
    { command: "blip pdf split report.pdf --span 5 --dir report-parts" },
  ],
};

const rotateHelp: CliCommandSpec = {
  name: "rotate",
  summary: "Rotate PDF pages with pdfcpu",
  usage: ["blip pdf rotate <file.pdf> --degrees <multiple-of-90> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--degrees"],
      valueName: "degrees",
      description: "Clockwise rotation as a required non-zero multiple of 90",
    },
    {
      flags: ["--pages"],
      valueName: "selection",
      description: "Optional pdfcpu page selection, for example 1-3,5 or odd",
    },
    ...outputOptions,
  ],
  examples: [
    { command: "blip pdf rotate scan.pdf --degrees 90" },
    { command: "blip pdf rotate scan.pdf --degrees 180 --pages odd --replace" },
  ],
};

export const pdfHelp: CliCommandSpec = {
  name: "pdf",
  summary: "Compress and edit PDF documents",
  usage: ["blip pdf <operation> [options]"],
  runnable: false,
  subcommands: [compressHelp, mergeHelp, splitHelp, rotateHelp],
};
