---
name: blip
description: Operate the Blip personal-toolbox CLI for reusable local scripts, web search and retrieval, news, weather, translation, downloads, image, audio, video, PDF and office processing, document parsing, speech, QR codes, and notifications. Use when the user mentions Blip or asks to complete a task through an installed Blip capability. Consult Blip help instead of guessing options.
compatibility: Requires the blip executable on PATH and any provider credentials or local programs needed by the selected capability.
---

# Blip CLI

Use the installed `blip` executable. Treat Blip as a command-line tool, not as a
TypeScript library or codebase to modify.

## Workflow

1. Map the request to one command group below.
2. Run `blip help <command>` before unfamiliar or option-heavy operations.
3. Use only options shown by that installed version's help.
4. Execute the smallest command that satisfies the request.
5. Report the provider, output path, or concise result and any exact blocker.

Use `blip help <command> <operation>` for nested commands, such as
`blip help video convert` or `blip help news headlines`.

Prefix filenames starting with `--` with `./` when passing them as option values.

## Capability routing

| User goal | Command |
| --- | --- |
| Search the web | `blip search` |
| Register, discover, or run reusable local scripts | `blip script` |
| Fetch one page | `blip fetch` |
| Crawl pages or map links | `blip crawl`, `blip map` |
| Search news or headlines | `blip news` |
| Get weather | `blip weather` |
| Translate text | `blip translate` |
| Generate or process images | `blip image` |
| Generate or process video | `blip video` |
| Process audio | `blip audio` |
| Process PDFs | `blip pdf` |
| Convert office files to PDF | `blip office` |
| Parse documents into text, Markdown, or JSON | `blip parse` |
| Download files or supported media | `blip download` |
| Transcribe local audio or video | `blip transcribe` |
| Synthesize or play speech | `blip speak` |
| Send notifications | `blip notify` |
| Generate QR codes | `blip qr` |
| Diagnose setup | `blip doctor` |

## Reusable scripts

Search the registry before generating another disposable script for a repeated
task:

```bash
blip script list --json
blip script show <name> --json
```

Run `blip help script` or `blip help script <command>` before registry changes.
Everything after the registered name belongs to the script, so normal values,
flags, redirected files, pipes, and interactive stdin remain ordinary:

```bash
blip script run check-news --topic technology --limit 12
printf 'input\n' | blip script run analyze
```

- Register scripts only when the user asks to preserve them or clearly approves
  reuse. Copy by default; use `--move` only when explicitly requested.
- Use title, description, usage, and examples so future users and agents know
  what input the script expects.
- Inspect unfamiliar script metadata and managed path before execution when its
  purpose is unclear. Listing and showing metadata do not execute code.
- Never place credentials in script metadata or arguments. Scripts inherit the
  current environment and run locally with user permissions.
- Do not invent custom runtimes, shell command strings, or dependency installs.

## Download destinations

For named aria2c downloads, choose an unused filename on a filesystem that
supports hard links. For yt-dlp and Instaloader metadata-only downloads, use a
different directory if the metadata JSON already exists.

## TikTok downloads

Public TikTok video, photo, story, and short-link URLs route automatically to
TikWM. Run `blip help download tikwm` before using provider-specific controls.

- Use `--provider tikwm --quality hd|standard|watermarked` to choose a video
  variant. HD is the default.
- Use `--items` or `--exclude-items` for photo carousel selection.
- Use `--provider tikwm --music` to include source music, or `--music-only` to
  download only that soundtrack. Source music can differ from video audio.
- Use `--with-metadata` or `--metadata-only` for normalized post metadata.
- Do not add a story flag. Blip detects stories from TikWM metadata.
- TikWM is an unofficial remote service that receives the target URL. Never
  claim it is TikTok's official API or silently fall back after failure.

## Transcription

Run `blip help transcribe` before using provider models, timestamps, or media
preprocessing. Audio in supported speech formats uploads directly. Video and
other local media require FFmpeg to extract temporary WAV audio.

- Use `--trim-silence` only when leading and trailing silence should be removed.
  Internal pauses remain intact.
- Timestamps combined with `--trim-silence` reference processed audio, not the
  original media timeline.
- Use `--out` to save `.txt` or `.json` transcripts. Existing files require
  explicit `--force`.
- Do not claim that the speech-to-text provider accepts video. Blip converts it
  locally before making one provider request.

To save trimmed audio before a separate timestamped transcription, use:

```bash
blip audio convert input.mp4 --to wav --trim-silence --out trimmed.wav
```

## Audio trimming and splitting

Use `blip audio trim` for explicit start/end ranges and select the output format
with `--to`. Use `blip audio split --duration <time>` for fixed-size chunks, or
add `--strategy silence-before` to choose nearby silence without exceeding the
requested duration.

- Splitting preserves supported input format and always writes `manifest.json`.
- Use manifest part order and `startMs` offsets instead of scanning directory
  filenames or assuming exact target durations.
- Existing output directories are allowed. Unrelated files are never removed.
- Without `--force`, generated filename collisions fail. With `--force`, only
  colliding generated parts and manifest are replaced.

## Document parsing

Use `blip parse <file>` to extract Markdown, text, or structured JSON from documents:

```bash
blip parse report.pdf --out report.md --images report-images
blip parse scan.pdf --provider paddleocr --orientation-classify --unwarp --out scan.md --images scan-images
```

- Keep the image directory separate from the output file.
- Inspect `blip help parse` for provider-specific options (`--tier`, `--version`,
  `--prompt` for `llamaparse`; `--orientation-classify`, `--unwarp`,
  `--chart-recognition` for `paddleocr`).
- `llamaparse` and `paddleocr` upload input files to remote APIs; `markitdown`
  runs locally.
- `--pages` selects 1-based pages for `llamaparse` and `paddleocr`; `markitdown`
  rejects `--pages` and `--images`.

## Invocation rules

- Quote prompts, URLs, and file paths so the shell passes each as one argument.
- Prefer structured JSON when the command help exposes `--json` or a JSON
  format and the result will be processed further.
- Use explicit providers only when the user selects one or the installed setup
  requires disambiguation. Do not invent fallback between providers.
- Preserve existing output. Use `--force` or `--replace` only when the user
  explicitly requests replacement. For staged file outputs, replacing a symlink
  replaces the link itself. If a parse or audio split rollback is incomplete,
  preserve any `.*.blip-backup` files for recovery.
- Keep credentials in Blip configuration. Never print, copy, or place secrets
  directly in command arguments.
- Use `blip --version` to check the installed version. Run `blip update` only
  on explicit request. The update leaves installed skills unchanged.
  Repeating `install.sh` also checks for updates. Use `--force` only for an
  explicit reinstall or repair and `--skill` only for a requested skill install.
- Do not install external programs, change configuration, or run uninstall
  commands unless the user asks.

## Failures

If Blip reports missing configuration or a local dependency, preserve its exact
error and explain the required provider, credential name, or executable. Run
`blip doctor` when diagnosis is useful, but do not silently switch providers or
weaken the requested operation.

If `blip` is unavailable, stop and report that the CLI must be installed. Do not
substitute unrelated tools while claiming the result came from Blip.
