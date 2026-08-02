# Blip

Blip is a personal toolbox for reusable utilities and automation. A capability is implemented once and can later be exposed through a library API, CLI, HTTP API, or MCP server.

The project is intentionally small and capability-driven.

## Requirements

- [Bun](https://bun.sh/)
- [`aria2c`](https://aria2.github.io/) for media downloads

`aria2c` must be available on `PATH`, or configured with `BLIP_ARIA2C_BINARY`.

## Install

```bash
bun install
```

## Doctor

Check required external dependencies:

```bash
bun run blip doctor
```

The command resolves `aria2c` and runs `aria2c --version`. Dependency checks do not run during module import.

## Download

```bash
bun run blip download https://example.com/file.zip
```

Choose a directory and output filename:

```bash
bun run blip download https://example.com/file.zip \
  --dir storage/downloads \
  --out archive.zip
```

## Configuration

```text
BLIP_ARIA2C_BINARY      executable name or path, default: aria2c
BLIP_DOWNLOAD_DIR       download directory, default: storage/downloads
BLIP_ARIA2C_TIMEOUT_MS  positive integer, default: 1800000
```

## Library usage

```ts
import { createBlip } from "./src/index.ts";

const blip = createBlip();

const result = await blip.mediaDownloader.aria2c.download({
  url: "https://example.com/file.zip",
  fileName: "archive.zip",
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

The first vertical slice is the `aria2c` media-downloader provider with library, CLI, dependency diagnostics, configuration, and focused tests.

HTTP and MCP adapters should be added only after the service API works cleanly through the library and CLI.
