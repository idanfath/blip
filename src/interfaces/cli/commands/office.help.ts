import { officeDocumentFormats } from "@src/services/document-processor/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const convertHelp: CliCommandSpec = {
  name: "convert",
  summary: "Convert an office document to PDF with LibreOffice",
  usage: ["blip office convert <file> --to pdf [options]"],
  arguments: [
    {
      name: "file",
      description: `Source ${officeDocumentFormats.join(", ")} file`,
    },
  ],
  options: [
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select output format",
      choices: ["pdf"],
    },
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
  ],
  notes: [
    "Without --out, output is <source-name>.pdf beside the source.",
    "LibreOffice runs headlessly with an isolated temporary user profile.",
    "Existing outputs are preserved unless --force is used with --out.",
  ],
  examples: [
    { command: "blip office convert report.docx --to pdf" },
    {
      command: "blip office convert slides.pptx --to pdf --out deck.pdf",
    },
    {
      command:
        "blip office convert budget.xlsx --to pdf --out budget.pdf --force",
    },
  ],
};

export const officeHelp: CliCommandSpec = {
  name: "office",
  summary: "Convert office documents with LibreOffice",
  usage: ["blip office <operation> [options]"],
  runnable: false,
  subcommands: [convertHelp],
};
