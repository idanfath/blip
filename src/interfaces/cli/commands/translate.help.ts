import type { CliCommandSpec } from "../help/types.ts";

export const translateHelp: CliCommandSpec = {
  name: "translate",
  summary: "Translate text through Google Translate web",
  usage: ["blip translate <text> --to <language> [options]"],
  arguments: [
    {
      name: "text",
      description: "Text to translate, up to 5000 characters",
    },
  ],
  options: [
    {
      flags: ["--to"],
      valueName: "language",
      description: "Target language code",
      notes: ["Required"],
    },
    {
      flags: ["--from"],
      valueName: "language",
      description: "Source language code",
      defaultValue: "auto",
    },
    {
      flags: ["--json"],
      description: "Print the normalized result as JSON",
    },
  ],
  notes: [
    "Uses an undocumented Google Translate web endpoint without an API key.",
    "Availability, limits, and response compatibility are not guaranteed.",
  ],
  examples: [
    { command: 'blip translate "Hello world" --to id' },
    { command: 'blip translate "Selamat pagi" --from id --to en' },
    { command: 'blip translate "Hello world" --to id --json' },
  ],
};
