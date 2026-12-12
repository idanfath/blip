import { audioHelp, videoHelp } from "../commands/media.help.ts";
import { doctorHelp } from "../commands/doctor.help.ts";
import { downloadHelp } from "../commands/download.help.ts";
import { crawlHelp, fetchHelp, mapHelp } from "../commands/fetch.help.ts";
import { imageHelp } from "../commands/image.help.ts";
import { newsHelp } from "../commands/news.help.ts";
import { notifyHelp } from "../commands/notify.help.ts";
import { officeHelp } from "../commands/office.help.ts";
import { parseHelp } from "../commands/parse.help.ts";
import { pdfHelp } from "../commands/pdf.help.ts";
import { qrHelp } from "../commands/qr.help.ts";
import { searchHelp } from "../commands/search.help.ts";
import { scriptHelp } from "../commands/script.help.ts";
import { skillHelp } from "../commands/skill.help.ts";
import { speakHelp } from "../commands/speak.help.ts";
import { transcribeHelp } from "../commands/transcribe.help.ts";
import { translateHelp } from "../commands/translate.help.ts";
import { uninstallHelp } from "../commands/uninstall.help.ts";
import { weatherHelp } from "../commands/weather.help.ts";
import type { CliCommandSpec } from "./types.ts";

export const rootCommandSpec: CliCommandSpec = {
  name: "blip",
  summary: "Personal toolbox for reusable utilities and automation",
  usage: ["blip <command> [options]", "blip help [command [topic]]"],
  runnable: false,
  options: [
    { flags: ["--version", "-V"], description: "Print the Blip version" },
  ],
  subcommands: [
    audioHelp,
    crawlHelp,
    doctorHelp,
    downloadHelp,
    fetchHelp,
    imageHelp,
    mapHelp,
    newsHelp,
    notifyHelp,
    officeHelp,
    parseHelp,
    pdfHelp,
    qrHelp,
    searchHelp,
    scriptHelp,
    skillHelp,
    speakHelp,
    transcribeHelp,
    translateHelp,
    uninstallHelp,
    {
      name: "update",
      summary: "Update the managed Linux x64 binary from GitHub Releases",
      usage: ["blip update"],
      notes: [
        "Checks the latest stable release and verifies SHA-256 before installation.",
        "Installed skills stay unchanged. Refresh them separately with blip skill install --target agents.",
      ],
    },
    {
      name: "version",
      summary: "Print the Blip version",
      usage: ["blip version", "blip --version", "blip -V"],
    },
    videoHelp,
    weatherHelp,
  ],
  notes: [
    "Use blip <command> --help or blip help <command> for detailed help.",
    "Use blip help download <provider> for provider-specific download fields.",
  ],
};
