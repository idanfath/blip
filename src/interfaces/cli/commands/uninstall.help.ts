import type { CliCommandSpec } from "../help/types.ts";

export const uninstallHelp: CliCommandSpec = {
  name: "uninstall",
  summary: "Remove the user-installed Blip binary and completions",
  usage: ["blip uninstall"],
  notes: [
    "Removes only files recorded by the Blip user installer.",
    "Configuration, credentials, SQLite data, cache, and generated files are preserved.",
  ],
};
