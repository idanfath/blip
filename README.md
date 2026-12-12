<div align="center">

# Blip

**One command line for the small jobs you keep looking up tools for.**

Compress a video, parse a PDF, download a post, search the web, transcribe a
recording, and more.

[![CI](https://github.com/idanfath/blip/actions/workflows/ci.yml/badge.svg)](https://github.com/idanfath/blip/actions/workflows/ci.yml)
[![Bun](https://img.shields.io/badge/runtime-Bun-f9f1e1?logo=bun&logoColor=black)](https://bun.sh/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[Install](#install) · [Capabilities](#capabilities) · [Requirements](#requirements) · [Configuration](#configuration) · [Library](#library) · [Development](#development)

</div>

```bash
blip video compress recording.mov
blip image rmbg portrait.jpg
blip parse report.pdf --out report.md
blip download "https://www.youtube.com/watch?v=VIDEO_ID"
blip search "latest Bun release"
blip transcribe interview.mp4 --trim-silence
```

- **One interface, many tools.** Blip wraps FFmpeg, pdfcpu, yt-dlp, and hosted
  APIs behind consistent commands.
- **Careful with your files.** Existing files are preserved unless you pass
  `--force` or `--replace`.
- **No silent fallback.** If a provider fails, Blip says so. It never switches to
  another one behind your back.
- **Ready for scripts and agents.** Many commands print normalized JSON, and an
  optional [agent skill](docs/utilities.md#agent-skills) is included.

## Install

### Linux x64 binary

Once the first [GitHub Release](https://github.com/idanfath/blip/releases)
is available, Linux x64 users with glibc, curl and GNU coreutils can install
the latest stable version without Bun or Git.

```sh
curl -qfsSL https://raw.githubusercontent.com/idanfath/blip/main/install.sh -o install.sh
sh install.sh
blip --version
blip update
```

Review the script before running it. It verifies SHA-256 and installs to
`~/.local/bin/blip`. Running it again works like `blip update`. It checks the
latest version and downloads the binary only when a newer release exists.

- `sh install.sh --force` reinstalls the same version or upgrades. It skips
  a known newer local version.
- `sh install.sh --skill` installs or refreshes the bundled agent skill even
  when the binary is current. You can combine both flags.

See [installation details](docs/configuration.md#installed-files).

### From source

Use this method before the first release or to build locally with [Bun](https://bun.sh/).

```bash
git clone https://github.com/idanfath/blip.git
cd blip
bun install
bun run install-cli
```

This builds a standalone executable in `~/.local/bin`. Make sure that folder is
on your `PATH`, then check your setup:

```bash
blip doctor
```

Every command documents its own options and examples:

```bash
blip --help
blip help video compress
```

Supply a value after each option that takes one. If a filename starts with
`--`, prefix it with `./` so Blip reads it as a path.

To run from source without installing, use `bun run blip` in place of `blip`. To
uninstall, run `blip uninstall`. Your configuration, data, and generated files
are kept.

## Capabilities

### Media

| Command | What it does | Powered by |
| --- | --- | --- |
| [`image`](docs/media.md#image-transforms) | Convert, compress, resize, crop, rotate, remove backgrounds, [generate](docs/media.md#image-generation) | Sharp, libheif, rembg, remove.bg, Gemini |
| [`video`](docs/media.md#audio-and-video-transforms) | Convert, compress, trim, resize, crop, rotate, remux, take thumbnails, [generate](docs/media.md#video-generation) | FFmpeg, Veo |
| [`audio`](docs/media.md#audio-and-video-transforms) | Convert, trim, split on silence, remux | FFmpeg |
| [`download`](docs/downloads.md) | Save files and posts from YouTube, Instagram, TikTok, Threads, and more | aria2c, yt-dlp, Instaloader, TikWM, BTCH |

### Documents

| Command | What it does | Powered by |
| --- | --- | --- |
| [`pdf`](docs/documents.md#pdf-processing) | Compress, render, merge, split, reorder, rotate, edit metadata | Ghostscript, pdfcpu |
| [`office`](docs/documents.md#office-conversion) | Convert DOCX, PPTX, and XLSX to PDF | LibreOffice |
| [`parse`](docs/documents.md#document-parsing) | Turn documents into Markdown, text, or JSON | LlamaParse, PaddleOCR, MarkItDown |

### Web and information

| Command | What it does | Powered by |
| --- | --- | --- |
| [`search`](docs/web.md#search) | Search the web | Serper, Tavily, Exa |
| [`fetch`, `crawl`, `map`](docs/web.md#fetch-crawl-and-map) | Read pages as Markdown and discover links | Exa, Tavily |
| [`news`](docs/web.md#news) | Search articles and get headlines | GNews, Currents, NewsData |
| [`weather`](docs/web.md#weather) | Current, hourly, and daily forecasts | Open-Meteo, WeatherAPI |
| [`translate`](docs/web.md#translate) | Translate text | Google Translate web |

### Speech

| Command | What it does | Powered by |
| --- | --- | --- |
| [`transcribe`](docs/speech.md#speech-to-text) | Turn audio or video into text | Groq, 9Router |
| [`speak`](docs/speech.md#text-to-speech) | Turn text into audio | Deepgram, 9Router |

### Utilities

| Command | What it does | Powered by |
| --- | --- | --- |
| [`script`](docs/utilities.md#script-registry) | Save and run your own scripts by name | Bun, Python, Bash |
| [`notify`](docs/utilities.md#notifications) | Send a message | Discord, Telegram |
| [`qr`](docs/utilities.md#qr-codes) | Create a QR code in the terminal or as PNG | Built in |
| [`skill`](docs/utilities.md#agent-skills) | Teach coding agents to use Blip | Built in |
| [`doctor`](docs/configuration.md#checking-your-setup) | Check tools and configuration | Built in |

## Requirements

Only Bun is needed to install Blip. Add the other tools for the features you
use. `blip doctor` shows what is missing.

| Feature | Install |
| --- | --- |
| Audio and video | `ffmpeg` and `ffprobe` |
| Speech playback | `ffplay` |
| PDF compression and rendering | [Ghostscript](https://www.ghostscript.com/) |
| Other PDF operations | [pdfcpu](https://pdfcpu.io/) |
| Office conversion | [LibreOffice](https://www.libreoffice.org/) |
| Local document parsing | [MarkItDown](https://github.com/microsoft/markitdown) |
| File downloads | [aria2c](https://aria2.github.io/) |
| YouTube downloads | [yt-dlp](https://github.com/yt-dlp/yt-dlp) |
| Instagram downloads | [Instaloader](https://instaloader.github.io/) |
| HEIC images | [libheif](https://github.com/strukturag/libheif) 1.21.2 or newer |
| Local background removal | [rembg](https://github.com/danielgatis/rembg) |

Hosted providers need an API key. These work without one: weather through
Open-Meteo, translation, and public downloads.

## Configuration

Put your keys in `~/.config/blip/.env`. Add only the ones you need:

```env
BLIP_TAVILY_API_KEY=...
BLIP_GROQ_API_KEY=...
BLIP_WEATHER_LOCATION=Makassar, Indonesia
```

When several providers are configured for one capability, choose a default such as
`BLIP_SEARCH_PROVIDER=tavily`, or pass `--provider`.

See the [configuration reference](docs/configuration.md) for every variable and
the order in which values apply.

## Library

The CLI is a thin layer over a TypeScript API. From a source checkout:

```ts
import { createBlip } from "./src/index.ts";

const blip = createBlip();

const { results } = await blip.search.search({ query: "latest Bun release" });

await blip.mediaProcessor.compressMedia({
  inputPath: "recording.mp4",
  level: "balanced",
});

await blip.notifier.send({ content: "Compression complete" });
```

Every capability has typed requests and results. See
[`src/bootstrap.ts`](src/bootstrap.ts) for what `createBlip()` returns.

## Development

```bash
bun run check   # formatting, lint, and types
bun --no-env-file run test
bun run build   # writes dist/blip
```

The test launcher sets temporary HOME and XDG directories before Bun starts, clears inherited environment
variables except PATH, and blocks unmocked fetch calls through a preload.
Direct `bun test` uses only the preload. Native home and PATH lookups and
default subprocess environments can retain launch values in that mode. CLI test subprocesses
disable Bun's automatic environment-file loading. The test preload does not
sandbox other network APIs or external processes.

Read [`AGENTS.md`](AGENTS.md) before making changes and
[`docs/architecture.md`](docs/architecture.md) before changing code structure.
