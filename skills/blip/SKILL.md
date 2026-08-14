---
name: blip
description: Operate the Blip personal-toolbox CLI for web search and retrieval, news, weather, translation, downloads, image, audio, video, PDF and office processing, document parsing, speech, QR codes, and notifications. Use when the user mentions Blip or asks to complete a task through an installed Blip capability. Consult Blip help instead of guessing options.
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

## Capability routing

| User goal | Command |
| --- | --- |
| Search the web | `blip search` |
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
| Transcribe audio | `blip transcribe` |
| Synthesize or play speech | `blip speak` |
| Send notifications | `blip notify` |
| Generate QR codes | `blip qr` |
| Diagnose setup | `blip doctor` |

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

## Invocation rules

- Quote prompts, URLs, and file paths so the shell passes each as one argument.
- Prefer structured JSON when the command help exposes `--json` or a JSON
  format and the result will be processed further.
- Use explicit providers only when the user selects one or the installed setup
  requires disambiguation. Do not invent fallback between providers.
- Preserve existing output. Use `--force` or `--replace` only when the user
  explicitly requests replacement.
- Keep credentials in Blip configuration. Never print, copy, or place secrets
  directly in command arguments.
- Do not install external programs, change configuration, or run uninstall
  commands unless the user asks.

## Failures

If Blip reports missing configuration or a local dependency, preserve its exact
error and explain the required provider, credential name, or executable. Run
`blip doctor` when diagnosis is useful, but do not silently switch providers or
weaken the requested operation.

If `blip` is unavailable, stop and report that the CLI must be installed. Do not
substitute unrelated tools while claiming the result came from Blip.
