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

    if (command === "audio") {
      return await runAudio(args.slice(1));
    }

    if (command === "crawl") {
      return await runCrawl(args.slice(1));
    }

    if (command === "doctor") {
      return await runDoctor();
    }

    if (command === "download") {
      return await runDownload(args.slice(1));
    }

    if (command === "fetch") {
      return await runFetch(args.slice(1));
    }

    if (command === "map") {
      return await runMap(args.slice(1));
    }

    if (command === "image") {
      return await runImage(args.slice(1));
    }

    if (command === "news") {
      return await runNews(args.slice(1));
    }

    if (command === "notify") {
      return await runNotify(args.slice(1));
    }

    if (command === "office") {
      return await runOffice(args.slice(1));
    }

    if (command === "parse") {
      return await runParse(args.slice(1));
    }

    if (command === "pdf") {
      return await runPdf(args.slice(1));
    }

    if (command === "qr") {
      return await runQr(args.slice(1));
    }

    if (command === "search") {
      return await runSearch(args.slice(1));
    }

    if (command === "script") {
      return await runScript(args.slice(1));
    }

    if (command === "skill") {
      return await runSkill(args.slice(1));
    }

    if (command === "speak") {
      return await runSpeak(args.slice(1));
    }

    if (command === "transcribe") {
      return await runTranscribe(args.slice(1));
    }

    if (command === "translate") {
      return await runTranslate(args.slice(1));
    }

    if (command === "uninstall") {
      return await runUninstall(args.slice(1));
    }

    if (command === "video") {
      return await runVideo(args.slice(1));
    }

    if (command === "weather") {
      return await runWeather(args.slice(1));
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
