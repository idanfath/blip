# Blip Architecture

## Purpose

Blip is a collection of reusable capabilities that can be called through several interfaces without duplicating implementation logic.

A capability should be usable directly as TypeScript and later exposed through:

- a CLI command;
- an HTTP endpoint;
- an MCP tool.

All interfaces must call the same service or workflow code.

## Dependency direction

```text
interfaces -> workflows/services -> providers/shared
```

Dependencies flow inward only:

- Interfaces may call workflows or services.
- Workflows may combine several services.
- Services may use their providers and shared helpers.
- Providers must not depend on interfaces or workflows.
- Shared helpers must not depend on a specific service.

## Module imports

Blip defines one TypeScript path alias:

```text
@src/* -> src/*
```

Use `@src/*` for imports that cross folders or architecture layers:

```ts
import { runProcess } from "@src/shared/process/run-process.ts";
```

Keep relative imports for files inside the same feature or directory. Do not add aliases for every folder.

## Project structure

```text
src/
├── services/
│   └── service-name/
│       ├── providers/
│       ├── config.ts
│       ├── types.ts
│       ├── errors.ts
│       ├── service.ts      # optional
│       └── index.ts
├── workflows/
├── shared/
│   ├── process/
│   ├── files/
│   ├── http/
│   └── errors/
├── interfaces/
│   ├── cli/
│   ├── http/
│   └── mcp/
├── config/
│   ├── env.ts
│   ├── app.ts
│   └── index.ts
├── bootstrap.ts
└── index.ts
```

Folders should be created only when they contain real code. Empty speculative layers are discouraged.

## Services

A service folder owns one capability, such as media downloading, storage, search, or document processing.

Typical files:

- `types.ts` defines inputs, outputs, options, and provider contracts.
- `config.ts` defines service-specific configuration types and defaults.
- `errors.ts` defines errors callers must distinguish.
- `providers/` contains concrete implementations such as `aria2c`, Cobalt, or local storage.
- `service.ts` coordinates providers only when real cross-provider behavior exists.
- `index.ts` exposes the service's public API and should normally contain exports only.

Do not add `service.ts` merely to wrap one provider. A service may select among providers when one capability has multiple implementations and selection is explicit or based on narrow deterministic input rules. Provider failure must not trigger silent fallback.

### Providers

A provider implements a specific mechanism. For example:

```text
media-downloader/
└── providers/
    ├── aria2c.ts
    └── yt-dlp.ts
```

Callers may use deterministic service selection or select a provider explicitly:

```ts
await blip.mediaDownloader.download({ url });
await blip.mediaDownloader.aria2c.download({ url });
await blip.mediaDownloader.ytDlp.download({ url });
```

Automatic selection recognizes a narrow set of YouTube video URL forms and otherwise uses aria2c. Explicit selection always wins. Do not probe the network merely to select a provider, and do not silently retry with another provider after failure.

Do not force providers with different capabilities into one oversized interface. aria2c uses a literal output filename while yt-dlp uses an output template and reports final paths after post-processing. Define provider-specific request and result types where behavior differs.

## Workflows

A workflow represents one user goal requiring several services.

Examples:

- download a video, extract audio, then transcribe it;
- parse a document, store generated assets, then return metadata;
- read a URL, summarize it, then send a notification.

A single service call is not a workflow. Interfaces should call a service directly when no cross-service coordination exists.

## Shared code

`shared/` contains small technical helpers reused by multiple services.

Examples:

- subprocess execution with timeout and output capture;
- temporary-file lifecycle;
- path safety;
- MIME helpers;
- `fetch` timeout handling;
- common dependency errors.

Code used by only one service stays in that service. Move it to `shared/` after reuse is real, not anticipated.

Avoid generic dumping grounds such as `utils.ts`.

## Configuration

Configuration has three levels.

### Service configuration

Each service owns its configuration type and defaults in its local `config.ts`.

```ts
export interface Aria2cConfig {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
}

export interface YtDlpConfig {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
}
```

### Environment parsing

`src/config/env.ts` reads and validates environment variables. Other modules should not repeatedly parse `process.env`.

### Application configuration

`src/config/app.ts` combines parsed environment values with service defaults into the complete application configuration.

`src/config/index.ts` exports the public configuration API.

## Bootstrap

`src/bootstrap.ts` is the composition root. It chooses concrete providers, supplies configuration, connects dependencies, and returns the configured Blip object.

```ts
const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
const mediaDownloader = new MediaDownloaderService(aria2c, ytDlp);
```

Providers must receive configuration through constructors or explicit arguments. They must not import the root application configuration directly.

Bootstrap answers:

- Which provider implementation is used?
- Which configuration does it receive?
- Which repositories or other dependencies does a service receive?
- Which configured objects are exposed to callers?

## Interfaces

Interfaces are thin adapters.

They may:

- parse CLI arguments;
- validate HTTP or MCP input at the trust boundary;
- call a service or workflow;
- translate results and errors into interface-specific output.

They must not contain downloading, parsing, processing, or workflow logic.

```text
CLI  ┐
HTTP ├── same service or workflow
MCP  ┘
```

## Errors

Use plain `Error` for failures that callers only display or propagate.

Create a custom error when a caller must react differently, such as:

- missing dependency;
- invalid external input;
- timeout;
- unsupported format;
- provider unavailable.

Fallback between providers must be explicit. A provider failure must not silently invoke another provider unless the caller selected a documented fallback policy.

## Import behavior

Importing a module must not:

- start a server;
- spawn a process;
- validate every optional dependency;
- print warnings;
- create directories;
- connect to external services.

Dependency checks should happen when constructing or invoking the relevant capability, or through an explicit diagnostics command.

Blip's `doctor` command performs deeper checks such as resolving `aria2c` and `yt-dlp`, running their version commands, and warning when yt-dlp cannot find `ffmpeg` or `ffprobe`. Normal downloads resolve the selected provider binary immediately before execution.

## Public exports

Feature `index.ts` files expose one service's public surface.

Root `src/index.ts` exposes the package's public library surface.

Executable entry points belong under `src/interfaces/`, not in the root library entry point.

## Testing

Non-trivial logic should leave one focused runnable check.

Prefer:

- service tests using fake providers;
- provider tests around argument construction and response parsing;
- workflow tests using fake services;
- small fixtures under `tests/fixtures/`.

Do not add a large testing abstraction before the first real tests need it.

## Design rules

- Prefer Bun and web-standard APIs before dependencies.
- Build current use cases, not speculative extension systems.
- No plugin system, dependency container, registry, factory, or base class without a current need.
- No interface with one implementation unless it isolates a meaningful external boundary or enables a focused test.
- Keep providers independent from CLI, HTTP, and MCP concerns.
- Keep outputs structured so all interfaces can serialize or display them.
- Prefer deletion and direct code over premature abstraction.

## Documentation maintenance

Update documentation in the same change when code changes:

- public usage or behavior;
- configuration or environment variables;
- supported providers or capabilities;
- setup or external dependencies;
- architecture, dependency direction, or folder responsibilities.

Documentation changes are not required for internal refactors that preserve documented behavior.
