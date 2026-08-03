#!/usr/bin/env bun

import { runDoctor } from "./commands/doctor.ts";
import { runDownload } from "./commands/download.ts";
import { runNotify } from "./commands/notify.ts";
import { runQr } from "./commands/qr.ts";
import { runSearch } from "./commands/search.ts";
import { CliUsageError, handleCliError } from "./errors.ts";

const usage = `Usage:
  blip doctor
  blip notify <message> [--provider auto|discord|telegram|discord,telegram]
  blip qr <content> [--out <path>] [--force]
  blip search <query> [--provider serper|tavily] [--limit <1-20>] [--out <path>] [--force]
  blip download <url> [--provider auto|aria2c|yt-dlp|instaloader] [--dir <path>]
  blip download <url> --provider aria2c [--out <file-name>]
  blip download <url> --provider yt-dlp [--template <template>] [--resolution <height>]
  blip download <url> --provider yt-dlp --with-metadata [--meta <fields>] [--comments]
  blip download <url> --provider yt-dlp --metadata-only [--dir <path>] [--meta <fields>] [--comments]
  blip download <instagram-url> --provider instaloader [--username <name>] [--session-file <path>]
  blip download <instagram-url> --provider instaloader --with-metadata [--meta <fields>]
  blip download <instagram-url> --provider instaloader --metadata-only [--dir <path>] [--meta <fields>]

Discord notify options:
  --username <name>
  --avatar-url <url>

Telegram notify options:
  --chat-id <id>

Yt-dlp options:
  --comment-limit <count>
  --cookies-file <path>

Instaloader options:
  --username <name>
  --session-file <path>
`;

export async function main(args: readonly string[] = Bun.argv.slice(2)) {
  try {
    const command = args[0];

    if (!command || command === "help" || command === "--help" || command === "-h") {
      console.log(usage);
      return 0;
    }

    if (command === "doctor") {
      return await runDoctor();
    }

    if (command === "download") {
      return await runDownload(args.slice(1));
    }

    if (command === "notify") {
      return await runNotify(args.slice(1));
    }

    if (command === "qr") {
      return await runQr(args.slice(1));
    }

    if (command === "search") {
      return await runSearch(args.slice(1));
    }

    throw new CliUsageError(`unknown command: ${command}`);
  } catch (error) {
    return handleCliError(error, usage);
  }
}

if (import.meta.main) {
  process.exitCode = await main();
}
