#!/usr/bin/env bun

import { runDoctor } from "./commands/doctor.ts";
import { runDownload } from "./commands/download.ts";
import { runCrawl, runFetch, runMap } from "./commands/fetch.ts";
import { runImage } from "./commands/image.ts";
import { runAudio, runVideo } from "./commands/media.ts";
import { runNews } from "./commands/news.ts";
import { runNotify } from "./commands/notify.ts";
import { runOffice } from "./commands/office.ts";
import { runParse } from "./commands/parse.ts";
import { runPdf } from "./commands/pdf.ts";
import { runQr } from "./commands/qr.ts";
import { runSearch } from "./commands/search.ts";
import { runScript, scriptRunForwardsHelpFlag } from "./commands/script.ts";
import { runSkill } from "./commands/skill.ts";
import { runSpeak } from "./commands/speak.ts";
import { runTranscribe } from "./commands/transcribe.ts";
import { runTranslate } from "./commands/translate.ts";
import { runUninstall } from "./commands/uninstall.ts";
import { runWeather } from "./commands/weather.ts";
import { CliUsageError, handleCliError } from "./errors.ts";
import { renderHelp } from "./help/render.ts";
import { resolveCommandContext, resolveHelpRequest } from "./help/resolve.ts";
import { rootCommandSpec } from "./help/spec.ts";

const commandHandlers = new Map<
  string,
  (args: readonly string[]) => Promise<number>
>([
  ["audio", runAudio],
  ["crawl", runCrawl],
  ["doctor", runDoctor],
  ["download", runDownload],
  ["fetch", runFetch],
  ["image", runImage],
  ["map", runMap],
  ["news", runNews],
  ["notify", runNotify],
  ["office", runOffice],
  ["parse", runParse],
  ["pdf", runPdf],
  ["qr", runQr],
  ["search", runSearch],
  ["script", runScript],
  ["skill", runSkill],
  ["speak", runSpeak],
  ["transcribe", runTranscribe],
  ["translate", runTranslate],
  ["uninstall", runUninstall],
  ["video", runVideo],
  ["weather", runWeather],
]);

export const commandNames: readonly string[] = Object.freeze([
  ...commandHandlers.keys(),
]);

export async function main(args: readonly string[] = Bun.argv.slice(2)) {
  try {
    const help = scriptRunForwardsHelpFlag(args)
      ? undefined
      : resolveHelpRequest(rootCommandSpec, args);

    if (help) {
      process.stdout.write(renderHelp(help.command));
      return 0;
    }

    const command = args[0];

    const handler =
      command === undefined ? undefined : commandHandlers.get(command);
    if (handler) {
      return await handler(args.slice(1));
    }

    throw new CliUsageError(`unknown command: ${command}`);
  } catch (error) {
    const context = resolveCommandContext(rootCommandSpec, args);
    return handleCliError(error, renderHelp(context.command).trimEnd());
  }
}

if (import.meta.main) {
  process.exitCode = await main();
}
