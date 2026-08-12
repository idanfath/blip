import {
  documentCompressionLevels,
  pdfRenderFormats,
} from "@src/services/document-processor/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const fileOutputOptions = [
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
] satisfies NonNullable<CliCommandSpec["options"]>;

const outputOptions = [
  ...fileOutputOptions,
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

const renderHelp: CliCommandSpec = {
  name: "render",
  summary: "Render PDF pages to PNG or JPEG with Ghostscript",
  usage: ["blip pdf render <file.pdf> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--format"],
      valueName: "format",
      description: "Output image format",
      choices: pdfRenderFormats,
      defaultValue: "png",
    },
    {
      flags: ["--dpi"],
      valueName: "dpi",
      description: "Raster resolution from 1 to 1200 DPI",
      defaultValue: "150",
    },
    {
      flags: ["--quality"],
      valueName: "quality",
      description: "JPEG quality from 1 to 100",
      defaultValue: "90 for JPEG",
      notes: ["Supported only with --format jpeg"],
    },
    {
      flags: ["--pages"],
      valueName: "selection",
      description: "Optional Ghostscript page list, for example 1,3,5-7 or odd",
    },
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Write images into this new directory",
    },
  ],
  notes: [
    "The output directory must not already exist.",
    "Without --dir, output goes to <source-name>-rendered beside the source.",
    "Rendered files are numbered by output order as page-001, page-002, and so on.",
    "JPEG is lossy and usually less suitable than PNG for text-heavy pages.",
  ],
  examples: [
    { command: "blip pdf render report.pdf" },
    { command: "blip pdf render report.pdf --pages 1-3 --dpi 200" },
    {
      command:
        "blip pdf render photos.pdf --format jpeg --quality 90 --dir pages",
    },
  ],
};

const inspectHelp: CliCommandSpec = {
  name: "inspect",
  summary: "Inspect PDF structure and metadata with pdfcpu",
  usage: ["blip pdf inspect <file.pdf> [--json]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--json"],
      description: "Print normalized inspection data as JSON",
    },
  ],
  examples: [
    { command: "blip pdf inspect report.pdf" },
    { command: "blip pdf inspect report.pdf --json" },
  ],
};

const validateHelp: CliCommandSpec = {
  name: "validate",
  summary: "Validate PDF specification compliance with pdfcpu",
  usage: ["blip pdf validate <file.pdf> [--strict]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--strict"],
      description: "Use strict PDF validation instead of the relaxed default",
    },
  ],
  notes: [
    "Relaxed mode accepts common real-world specification deviations.",
    "Validation is read-only and exits with an error when pdfcpu rejects the document.",
  ],
  examples: [
    { command: "blip pdf validate report.pdf" },
    { command: "blip pdf validate report.pdf --strict" },
  ],
};

const metadataSetHelp: CliCommandSpec = {
  name: "set",
  summary: "Set PDF metadata with pdfcpu",
  usage: ["blip pdf metadata set <file.pdf> [metadata] [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    { flags: ["--title"], valueName: "text", description: "Set Title" },
    { flags: ["--author"], valueName: "text", description: "Set Author" },
    { flags: ["--subject"], valueName: "text", description: "Set Subject" },
    {
      flags: ["--keyword"],
      valueName: "text",
      description: "Set a keyword; repeat to set several",
      notes: ["Supplying keywords replaces the existing keyword set"],
    },
    {
      flags: ["--property"],
      valueName: "name=value",
      description: "Set a custom property; repeat to set several",
    },
    ...outputOptions,
  ],
  examples: [
    {
      command:
        "blip pdf metadata set report.pdf --title 'Quarterly report' --author 'Acme'",
    },
    {
      command:
        "blip pdf metadata set report.pdf --keyword finance --keyword internal --replace",
    },
  ],
};

const metadataRemoveHelp: CliCommandSpec = {
  name: "remove",
  summary: "Remove PDF metadata with pdfcpu",
  usage: ["blip pdf metadata remove <file.pdf> <fields> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    { flags: ["--title"], description: "Remove Title" },
    { flags: ["--author"], description: "Remove Author" },
    { flags: ["--subject"], description: "Remove Subject" },
    { flags: ["--keywords"], description: "Remove all keywords" },
    {
      flags: ["--property"],
      valueName: "name",
      description: "Remove a custom property; repeat to remove several",
    },
    {
      flags: ["--all"],
      description: "Remove all pdfcpu properties and all keywords",
      notes: ["Cannot be combined with specific metadata fields"],
    },
    ...outputOptions,
  ],
  examples: [
    { command: "blip pdf metadata remove report.pdf --author --keywords" },
    { command: "blip pdf metadata remove report.pdf --all --replace" },
  ],
};

const metadataHelp: CliCommandSpec = {
  name: "metadata",
  summary: "Read or edit PDF metadata with pdfcpu",
  usage: [
    "blip pdf metadata <file.pdf> [--json]",
    "blip pdf metadata <set|remove> ...",
  ],
  arguments: [
    { name: "file.pdf", description: "Source PDF path when reading metadata" },
  ],
  options: [
    {
      flags: ["--json"],
      description: "Print normalized metadata as JSON",
    },
  ],
  subcommands: [metadataSetHelp, metadataRemoveHelp],
  examples: [
    { command: "blip pdf metadata report.pdf" },
    { command: "blip pdf metadata report.pdf --json" },
  ],
};

const extractHelp: CliCommandSpec = {
  name: "extract",
  summary: "Keep selected pages in a new PDF with pdfcpu",
  usage: ["blip pdf extract <file.pdf> --pages <selection> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--pages"],
      valueName: "selection",
      description: "Pages to keep, for example 1-3,7 or odd",
    },
    ...fileOutputOptions,
  ],
  notes: [
    "Without --out, output goes to <source-name>-extracted.pdf beside the source.",
    "Extract keeps the source PDF unchanged.",
  ],
  examples: [
    { command: "blip pdf extract report.pdf --pages 1-3,7" },
    {
      command: "blip pdf extract report.pdf --pages 1-3,7 --out selected.pdf",
    },
  ],
};

const removeHelp: CliCommandSpec = {
  name: "remove",
  summary: "Remove selected pages from a PDF with pdfcpu",
  usage: ["blip pdf remove <file.pdf> --pages <selection> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--pages"],
      valueName: "selection",
      description: "Pages to remove, for example 2,5 or even",
    },
    ...outputOptions,
  ],
  examples: [
    { command: "blip pdf remove report.pdf --pages 2,5" },
    { command: "blip pdf remove report.pdf --pages 2,5 --replace" },
  ],
};

const reorderHelp: CliCommandSpec = {
  name: "reorder",
  summary: "Create a PDF in an explicit page order with pdfcpu",
  usage: ["blip pdf reorder <file.pdf> --pages <sequence> [options]"],
  arguments: [{ name: "file.pdf", description: "Source PDF path" }],
  options: [
    {
      flags: ["--pages"],
      valueName: "sequence",
      description: "Desired page sequence, for example 3,1,2,4-8",
    },
    ...outputOptions,
  ],
  notes: [
    "The page sequence is passed to pdfcpu collect in the order provided.",
  ],
  examples: [
    { command: "blip pdf reorder report.pdf --pages 3,1,2,4-8" },
    {
      command: "blip pdf reorder report.pdf --pages 3,1,2,4-8 --replace",
    },
  ],
};

const createHelp: CliCommandSpec = {
  name: "create",
  summary: "Create a PDF from images and image directories with pdfcpu",
  usage: ["blip pdf create <image-or-directory>... --out <file.pdf> [options]"],
  arguments: [
    {
      name: "image-or-directory...",
      description: "Images or non-recursive directories to add in input order",
      required: true,
    },
  ],
  options: [
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write the created PDF to this path (required)",
    },
    {
      flags: ["--force"],
      description: "Replace an existing explicit output file",
    },
  ],
  notes: [
    "Supported images: JPG, JPEG, PNG, TIFF, and WebP.",
    "Images discovered inside each directory are naturally sorted by filename.",
    "Directory scanning is not recursive; shell globs also work before Blip receives arguments.",
  ],
  examples: [
    { command: "blip pdf create pages/ --out book.pdf" },
    { command: "blip pdf create cover.jpg pages/ --out book.pdf" },
    { command: "blip pdf create *.jpg --out scans.pdf" },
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
  subcommands: [
    compressHelp,
    renderHelp,
    inspectHelp,
    validateHelp,
    metadataHelp,
    extractHelp,
    removeHelp,
    reorderHelp,
    createHelp,
    mergeHelp,
    splitHelp,
    rotateHelp,
  ],
};
