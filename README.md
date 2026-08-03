# Blip

Blip is a personal toolbox for reusable utilities and automation. A capability is implemented once and can later be exposed through a library API, CLI, HTTP API, or MCP server.

The project is intentionally small and capability-driven.

## Requirements

- [Bun](https://bun.sh/)
- [`aria2c`](https://aria2.github.io/) for direct file downloads
- [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) for supported media sites
- `ffmpeg` and `ffprobe` are recommended for yt-dlp format merging and post-processing

Executables must be available on `PATH`, or configured with the environment variables below.

## Install

```bash
bun install
```

## Doctor

Check external dependencies:

```bash
bun run blip doctor
```

The command checks `aria2c` and `yt-dlp` versions. Missing `ffmpeg` or `ffprobe` is reported as a yt-dlp warning. Dependency checks do not run during module import.

## Download

Automatic provider selection routes recognized YouTube video URLs to yt-dlp and other URLs to aria2c:

```bash
bun run blip download https://example.com/file.zip
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID"
```

Choose a provider explicitly:

```bash
bun run blip download https://example.com/file.zip --provider aria2c
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" --provider yt-dlp
```

Choose a shared destination directory:

```bash
bun run blip download https://example.com/file.zip --dir storage/downloads
```

aria2c accepts a literal output filename:

```bash
bun run blip download https://example.com/file.zip \
  --provider aria2c \
  --out archive.zip
```

yt-dlp accepts a filename template. Path separators are rejected; use `--dir` for the destination directory:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --template "%(title)s [%(id)s].%(ext)s"
```

Provider-specific naming options require an explicit provider. Automatic routing never retries with another provider after a failure.

## Configuration

```text
BLIP_ARIA2C_BINARY      executable name or path, default: aria2c
BLIP_YTDLP_BINARY       executable name or path, default: yt-dlp
BLIP_DOWNLOAD_DIR       shared download directory, default: storage/downloads
BLIP_ARIA2C_TIMEOUT_MS  positive integer, default: 1800000
BLIP_YTDLP_TIMEOUT_MS   positive integer, default: 1800000
```

## Library usage

```ts
import { createBlip } from "./src/index.ts";

const blip = createBlip();

const automatic = await blip.mediaDownloader.download({
  url: "https://www.youtube.com/watch?v=VIDEO_ID",
});

const direct = await blip.mediaDownloader.aria2c.download({
  url: "https://example.com/file.zip",
  fileName: "archive.zip",
});

const media = await blip.mediaDownloader.ytDlp.download({
  url: "https://www.youtube.com/watch?v=VIDEO_ID",
  outputTemplate: "%(title)s.%(ext)s",
});
```

## Project structure

```text
src/
├── services/      individual capabilities and provider implementations
├── workflows/     use cases that combine multiple services
├── shared/        small technical helpers reused across services
├── interfaces/    CLI, HTTP, and MCP adapters
├── config/        environment parsing and application configuration
├── bootstrap.ts   constructs configured providers and services
└── index.ts       public library exports
```

See [`docs/architecture.md`](docs/architecture.md) for dependency rules, folder responsibilities, configuration flow, and implementation conventions.

## Development

```bash
bun run typecheck
bun test
```

Read [`AGENTS.md`](AGENTS.md) before making structural changes or delegating work to a coding agent.

## Current capability

The media-downloader capability supports aria2c and yt-dlp through direct provider APIs, deterministic automatic selection, CLI commands, dependency diagnostics, configuration, and focused tests.

HTTP and MCP adapters should be added only after the service API works cleanly through the library and CLI.
