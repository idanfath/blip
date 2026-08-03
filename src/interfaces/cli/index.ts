#!/usr/bin/env bun

import { runDoctor } from "./commands/doctor.ts";
import { runDownload } from "./commands/download.ts";
import { CliUsageError, handleCliError } from "./errors.ts";

const usage = `Usage:
  blip doctor
  blip download <url> [--provider auto|aria2c|yt-dlp] [--dir <path>]
  blip download <url> --provider aria2c [--out <file-name>]
  blip download <url> --provider yt-dlp [--template <file-name-template>]
`;

export async function main(args: readonly string[] = Bun.argv.slice(2)) {
  try {
    const command = args[0];

    if (!command || command === "help" || command === "--help" || command === "-h") {
      console.log(usage);
      return 0;
    }

    if (command === "doctor") {
      return runDoctor();
    }

    if (command === "download") {
      return runDownload(args.slice(1));
    }

    throw new CliUsageError(`unknown command: ${command}`);
  } catch (error) {
    return handleCliError(error, usage);
  }
}

if (import.meta.main) {
  process.exitCode = await main();
}
