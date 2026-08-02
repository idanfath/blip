# Blip

Blip is a personal toolbox for reusable utilities and automation. A capability is implemented once and can later be exposed through a library API, CLI, HTTP API, or MCP server.

The project is intentionally small and capability-driven. It is currently in the initial architecture and implementation stage.

## Requirements

- [Bun](https://bun.sh/)
- External tools required by individual providers, such as `yt-dlp` or `ffmpeg`, are documented by those services when implemented.

## Install

```bash
bun install
```

## Run

```bash
bun run src/index.ts
```

`src/index.ts` is currently the library entry point. CLI, HTTP, and MCP entry points will live under `src/interfaces/` as they are implemented.

## Project structure

```text
src/
├── services/      Individual capabilities and provider implementations
├── workflows/     Use cases that combine multiple services
├── shared/        Small technical helpers reused across services
├── interfaces/    CLI, HTTP, and MCP adapters
├── config/        Environment parsing and application configuration
├── bootstrap.ts   Constructs configured providers and services
└── index.ts       Public library exports
```

See [`docs/architecture.md`](docs/architecture.md) for dependency rules, folder responsibilities, configuration flow, and implementation conventions.

## Development

```bash
bunx tsc --noEmit
bun test
```

Read [`AGENTS.md`](AGENTS.md) before making structural changes or delegating work to a coding agent.

## Current direction

The first vertical slice should prove the full design with one real capability:

1. Define the media-downloader types and configuration.
2. Add the shared subprocess runner.
3. Implement a `yt-dlp` provider.
4. Construct it in `bootstrap.ts`.
5. Expose it through the CLI.
6. Add one focused test.

HTTP and MCP adapters should be added only after the service API works cleanly through the library and CLI.
