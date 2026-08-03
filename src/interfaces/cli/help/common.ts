import type { CliOptionSpec } from "./types.ts";

export const outputOptions: readonly CliOptionSpec[] = [
  {
    flags: ["--out"],
    valueName: "path",
    description: "Write the normalized result to a file",
  },
  {
    flags: ["--force"],
    description: "Replace an existing output file",
    notes: ["Requires --out"],
  },
];
