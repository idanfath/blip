import type { CliCommandSpec } from "../help/types.ts";

export const qrHelp: CliCommandSpec = {
  name: "qr",
  summary: "Generate a terminal or PNG QR code",
  usage: ["blip qr <content> [options]"],
  arguments: [
    {
      name: "content",
      description: "Content encoded in the QR code",
    },
  ],
  options: [
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write the QR code as a PNG file",
    },
    {
      flags: ["--force"],
      description: "Replace an existing PNG file",
      notes: ["Requires --out"],
    },
  ],
};
