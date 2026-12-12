# Blip Architecture

## Purpose

Blip is a collection of reusable capabilities that can be exposed through
several interfaces without duplicating implementation logic.

A capability should work as TypeScript first, then be reusable from:

- the CLI;
- a future HTTP API;
- a future MCP server.

Interfaces call the same service or workflow code. Provider details must not be
rebuilt inside an interface.

## Documentation ownership

Blip separates user documentation from developer architecture so each reader
gets one focused source and behavior is not maintained in two places.

- [README.md](../README.md) is the landing page. It owns the overview,
  installation, the capability table, requirements, and one short library
  example. Keep it near 200 lines.
- CLI help (`*.help.ts`) owns arguments, options, defaults, and command
  examples. Do not copy option lists into Markdown.
- Capability guides own behavior, provider differences, and user-visible limits
  that help does not cover: [media](media.md), [documents](documents.md),
  [web](web.md), [speech](speech.md), [downloads](downloads.md), and
  [utilities](utilities.md).
- [configuration.md](configuration.md) owns environment variables, value
  precedence, and installed paths.
- This document is the developer design guide. It owns dependency rules,
  folder responsibilities, composition, architectural decisions, and
  contributor guidance.
- [AGENTS.md](../AGENTS.md) owns repository change policy and exact
  verification requirements for contributors and coding agents.

Keep each fact in its owning document. Link to the canonical section instead
of copying it. When a change affects both behavior and architecture, update
both documents but describe each concern at its proper level:

- CLI help or capability guide: what changed for users and how to use it;
- architecture: why the boundary or responsibility changed.

This split reduces drift, shortens onboarding, and keeps design rationale out
of the operational guide.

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
- Root configuration may compose service configuration.
- `bootstrap.ts` may import every concrete component needed for construction.

## Project structure

```text
src/
├── services/
│   └── service-name/
│       ├── providers/
│       ├── config.ts
│       ├── types.ts
│       ├── errors.ts
│       ├── service.ts
│       └── index.ts
├── workflows/
├── shared/
├── interfaces/
│   └── cli/
├── config/
├── bootstrap.ts
└── index.ts
```

Folders and files are optional. Create them only when they contain real code.
Do not add empty HTTP, MCP, provider, workflow, error, or repository layers in
anticipation of future work.

## Module imports

Blip defines one TypeScript path alias:

```text
@src/* -> src/*
```

Use `@src/*` when an import crosses feature folders or architecture layers:

```ts
import { runProcess } from "@src/shared/process/run-process.ts";
```

Use relative imports within one feature or directory. Do not add aliases for
every folder.

## Interfaces

Interfaces are thin adapters. They may:

- parse CLI, HTTP, or MCP input;
- validate untrusted input at the boundary;
- translate input into typed service or workflow requests;
- format results and map errors for the transport.

Interfaces must not contain provider selection, downloading, provider response
normalization, media processing, or cross-service coordination.

CLI help uses declarative `*.help.ts` specifications. Shared help resolution
and rendering live under `src/interfaces/cli/help/`. Command modules retain
execution parsing and semantic compatibility checks.

Executable entry points belong under `src/interfaces/`. Root
`src/index.ts` remains a library entry point and must not start an interface.

## Services

A service folder owns one capability. Its usual files are:

- `types.ts` for public requests, results, options, and provider contracts;
- `config.ts` for service configuration and defaults;
- `errors.ts` for failures callers must distinguish;
- `providers/` for concrete mechanisms;
- `service.ts` for real provider coordination;
- `index.ts` for public exports.

Do not add `service.ts` merely to wrap one provider. A direct provider can be
the capability when one implementation and one operation exist.

Do not force providers with materially different behavior into an oversized
common interface. Share only fields and operations with honest common
semantics. Provider-specific operations and result types may remain explicit.

## Providers

A provider implements one concrete mechanism, such as an HTTP API, SDK route,
local executable, or image library.

Providers own:

- authentication transport;
- provider-specific request construction;
- response validation and normalization;
- status and process error mapping;
- provider-specific constraints.

Providers receive configuration through constructors or explicit arguments.
They must not import root application configuration or read Blip environment
variables directly.

### Selection and fallback

Single-provider capabilities use deterministic selection:

1. explicit request selection;
2. configured default;
3. sole usable provider;
4. a documented deterministic built-in default where the capability defines
   one.

Ambiguous or unavailable selection fails before provider execution. Provider
failure must not invoke another provider unless the caller selected a
documented fallback policy. Single-provider services do not perform
cross-provider fallback, merging, retries, or probing to choose a provider.

`NotifierService` is the deliberate multi-provider exception. Automatic mode
delivers to every configured notifier, and callers may select several
notifiers explicitly. All selected providers are attempted; partial failure is
reported without rolling back successful delivery.

## Workflows

A workflow represents one user goal that requires several services.

`SpeakAndPlayWorkflow` is the current workflow. It synthesizes speech once,
then passes the returned Blob to audio playback. Saving and playing reuse the
same synthesis result.

`TranscribeWorkflow` accepts one local audio or video path. Supported speech
audio goes directly to `SpeechToTextService`; video, unsupported audio formats,
and silence-trimmed input pass through `MediaProcessorService` as temporary WAV
audio first. The workflow owns temporary-file cleanup. Leading and trailing
silence trimming uses bounded FFmpeg detection and preserves internal pauses.
The speech-to-text service remains an audio-Blob capability.

A single service call is not a workflow. Keep orchestration in an interface
only when it is interface translation rather than reusable application logic.

## Capability composition

This table documents construction shape, not command usage. Operational
behavior belongs in the capability guides.

| Capability | Composition |
| --- | --- |
| Audio playback | Standalone `AudioPlayerService` |
| Document processing | `DocumentProcessorService` with LibreOffice office-to-PDF conversion, Ghostscript PDF compression/rendering, and pdfcpu inspection, validation, metadata, image-to-PDF creation, and structural editing |
| Document parsing | `ParserService` with LlamaParse, PaddleOCR, and local MarkItDown providers |
| Image generation | Direct `VertexImageProvider` |
| Video generation | Direct `VertexVideoProvider` through Bifrost's asynchronous video API |
| Media downloading | `MediaDownloaderService` with aria2c, yt-dlp, Instaloader, and narrow remote TikWM and BTCH support |
| Media processing | `MediaProcessorService` with Sharp, narrow libheif HEIC conversion, FFmpeg audio/video processing, rembg, and remove.bg |
| News | `NewsService` with GNews, Currents, and NewsData |
| Notifications | `NotifierService` with Discord and Telegram |
| QR generation | Standalone `QrService` |
| Search | `SearchService` with Serper, Tavily, and Exa |
| Personal scripts | `ScriptRegistryService` with XDG package storage and structured local runtime execution |
| Web fetch, crawl, and map | `FetchService` with direct Exa Contents and Tavily web providers |
| Speech to text | `SpeechToTextService` with Groq and 9Router |
| Text to speech | `TextToSpeechService` with Deepgram and 9Router |
| Translation | Direct `GoogleWebTranslationProvider` |
| Weather | `WeatherService` with Open-Meteo and WeatherAPI |
| Speak and play | Workflow combining text to speech and audio playback |
| Media transcription | Workflow combining media processing and speech to text |

Update this table when composition changes. Do not duplicate provider option
lists or command examples here.

Video generation is intentionally separate from media processing. `VertexVideoProvider`
owns Bifrost job creation, status polling, MP4 download validation, and safe output
writes. The public `video` CLI namespace routes `generate` directly to this provider
while inspection and transforms continue through `MediaProcessorService` and FFmpeg.
Bifrost resolves the supported Veo aliases; Blip performs no model fallback.

Document processing is intentionally separate from media processing. PDF
Office-to-PDF conversion routes directly to LibreOffice. Compression and page
rendering route directly to Ghostscript. Inspection, validation, metadata edits,
selected-page extract, page removal and reordering, image-to-PDF creation, merge,
fixed-span split, and page rotation route directly to pdfcpu. The operation
determines the provider, so there is no provider selector or fallback. Mutating
providers use structured subprocess arguments, write through temporary files or
directories, validate produced outputs, and commit only after successful
processing. LibreOffice conversion accepts one explicit DOCX, PPTX, or XLSX file
and runs with isolated temporary profile and output directories. Rendering
signature-validates each PNG or JPEG before the temporary directory is committed.
Metadata mutation operates on a temporary PDF copy; keyword replacement and
metadata removal may require several deterministic pdfcpu commands before
commit. Image-to-PDF input may contain explicit supported images or non-recursive
directories; directory contents are naturally sorted before provider execution.
pdfcpu runs with its user configuration disabled and offline mode enabled so
application behavior does not depend on machine-local pdfcpu configuration or
remote resources.

Document parsing is intentionally separate from document processing. `ParserService`
owns provider selection. `LlamaParseProvider` owns Llama Cloud upload, asynchronous V2
jobs, and rich response normalization. `PaddleOcrProvider` owns Baidu AI Studio
PaddleOCR-VL-1.6 async job submission, bounded polling, SSRF-guarded result and image
downloads, and per-page normalization. `MarkItDownProvider` owns bounded structured
local process execution and reports document-level Markdown without inventing page
metadata. The normalized discriminated union keeps only honest common projections
while job, tier, and version metadata stay on the LlamaParse result and job ID and model
stay on the PaddleOCR result. Optional embedded-
image extraction remains provider-owned through validated `Blob` assets; CLI output
owns filesystem writes, metadata-only JSON serialization, and relative Markdown and HTML
`<img>` reference rewriting. Screenshots and layout crops are not part of this contract. The
interface does not expose raw provider JSON. Explicit provider selection, a configured
default, or the sole available provider determines routing; provider failure never
triggers fallback. Local files are uploaded remotely only when LlamaParse or PaddleOCR
is invoked, and credential values remain inside provider transport.

Parser requests and results use provider-neutral bases plus provider-discriminated
members. Automatic requests accept only common controls; provider-specific controls
require explicit provider selection. Each provider receives its narrow execution
request without service selection fields. Provider results retain strongly typed
metadata without adding optional provider fields to the common result.

Web search is provider-neutral across Serper, Tavily, and Exa. `SearchService`
owns persistent read-through caching of successful normalized search results through
the shared SQLite TTL cache. Cache identity includes provider, normalized query,
result limit, and canonical Exa-specific controls when present. Output formatting,
output paths, overwrite controls, and caller cancellation remain outside cache
identity. Provider errors never populate the cache and `fresh` bypasses cache reads
without changing provider selection or fallback behavior.

`NewsService` uses the same cache for successful post-deduplication search and
headline results. Search and headline operations use separate namespaces, and cache
identity contains the selected provider plus normalized provider inputs. Output
paths, overwrite controls, and caller cancellation remain outside cache identity.

`WeatherService` caches successful current, hourly, and forecast results in separate
namespaces. Cache identity contains the selected provider plus the validated target,
unit system, and operation range. Output paths, overwrite controls, and caller
cancellation remain outside cache identity; `fresh` bypasses reads and replaces the
successful stored result.

`TextToSpeechService` caches model and voice catalogs only. Catalog identity contains
the provider and normalized route; language filtering happens after cache retrieval
so filtered views reuse one provider catalog. Warning-bearing catalogs are not
cached because they represent degraded dynamic discovery. Speech synthesis audio is
not cached.

Web fetch is provider-neutral across Exa and Tavily. `ExaFetchProvider` owns the
direct Contents API transport for single-URL fetch and subpage crawl operations.
`TavilyFetchProvider` owns direct Extract, Crawl, and Map API transport. Both reuse
root credentials without importing search providers. `FetchService` owns persistent
read-through caching of successful normalized fetch, crawl, and map results through
the shared SQLite TTL cache. Cache keys include provider and normalized retrieval
inputs; output serialization, output paths, overwrite controls, and post-retrieval
character truncation remain outside the cache key. Fetch and crawl use normal
provider selection and never fall back after provider failure. Map is available
only through Tavily and selects it as the sole map-capable provider. Crawl keeps
the root page separate from discovered subpages; map keeps the root URL separate
from discovered URLs. Structured extraction remains a future operation rather
than a fetch mode.

Media conversion uses deterministic capability routing. Existing format pairs
remain with Sharp. A `.heic` input or HEIC target routes to the narrow libheif
provider only when the pair is HEIC to JPEG/PNG or JPEG/PNG to HEIC. Unsupported
pairs fail before provider execution. Conversion exposes no provider selector and
provider failure never invokes the other mechanism.

Audio/video inspection, conversion, compression, trimming, audio splitting,
remuxing, thumbnail extraction, resizing, cropping, and rotation route directly
to FFmpeg and ffprobe through explicit media operations. They do not participate
in image provider routing. FFmpeg owns stream selection, codec presets,
timestamp and geometry validation, bounded silence detection, split-boundary
selection, subprocess error mapping, temporary output validation, manifests,
and collision-safe commit. Audio split may write into an existing caller-owned
directory but never deletes unrelated files; its manifest is authoritative for
ordered outputs and source offsets. Remux is explicit stream copy and never
falls back to conversion. Public operations do not accept raw FFmpeg arguments
or filter graphs, and process failure never selects another encoder or hardware
path.

CLI taxonomy remains independent from service composition. Public `audio` and
`video` command groups share `MediaProcessorService` and the FFmpeg provider;
interfaces restrict operations and output formats for each user-facing domain.
Do not duplicate providers or services merely because CLI namespaces overlap.

Media downloading also uses deterministic URL routing.
Recognized public TikTok post and short-link URLs route to the narrow TikWM
provider. TikWM owns its unofficial remote API transport, defensive metadata
normalization, video/photo/story classification, source-music handling,
carousel item selection, MIME-based output extensions, and collision-safe
writes. The story marker remains metadata rather than a separate media type.
TikWM failure never invokes yt-dlp, aria2c, or another downloader.

The script registry is a local folder-first capability. Each package under the
configured XDG data root owns its copied files and generated `script.json`
manifest. The service validates package names, metadata, entrypoint containment,
file types, and symlink absence; coordinates staged copy or move registration;
and invokes only the fixed Bun, Python, or Bash runtime selected by the manifest.
It does not use a provider, workflow, central database, repository abstraction,
plugin system, dependency installer, shell command string, or stored environment
variables. Its subprocess uses structured arguments and inherited terminal
streams so normal stdin, stdout, stderr, and exit behavior survive translation
through the CLI.

## Shared code

`shared/` contains small technical helpers reused across capabilities:

- subprocess execution and bounded output capture;
- HTTP timeout and caller-cancellation composition;
- exclusive output-file writing and staged commits with rollback for audio splits and parser output;
- SQLite connection setup and TTL cache infrastructure;
- installation ownership and removal;
- shared 9Router transport.

Code used by one service stays in that service. Move it to `shared/` only
after reuse is real. Avoid generic files such as `utils.ts`.

### Process execution

All external commands use structured argument arrays through
`src/shared/process/run-process.ts`. Never build shell command strings from
untrusted input.

Captured stdout and stderr share a byte limit. Timeouts, cancellation, and
output overflow signal the captured process group on POSIX, including children
holding pipes after the original process exits. Windows and interactive runs
signal the direct child only. The runner sends SIGTERM first, then SIGKILL
after one second if still waiting, and stops reading any remaining pipes.
Descendants outside the signaled group may continue independently.
Inherited-stdio mode is reserved for explicit local interactive capabilities
such as the personal script registry; captured output remains the default.

### HTTP

Shared HTTP code owns transport-neutral timeout and cancellation mechanics.
Payloads, credentials, statuses, and provider error wording remain inside each
provider.

### Files

`writeOutputFile` creates parent directories and stages bytes in a private
directory beside the destination. Providers can pass a completed regular file
on the destination filesystem to `commitStagedFile`. The caller owns staging
cleanup in a `finally` block. Services own extension, format and path rules.

- By default, a hard link publishes the complete file or fails on collision,
  including a dangling symlink. For single files, if linking is unsupported
  or disallowed, an exclusive copy still prevents clobbering but readers may
  see an incomplete copy. Never retry a collision with overwrite enabled.
- Explicit overwrite uses a single rename. On filesystems with atomic rename,
  readers see the old or new file. A destination symlink itself is replaced
  and other hard links retain the old data. Regular-file replacements inherit
  the destination's permission bits (`0777` mask). When a media replacement
  changes the extension, the provider passes the input path as `modeFrom`
  for exclusive publication and deletes the source only after success.
  Ownership, ACLs, special bits and extended attributes may change.
- Parser and audio split batches publish in order. Exclusive batches require
  hard links. Before overwriting an earlier output, Blip keeps a sibling
  backup until the last file commits. On failure, rollback checks the published
  file's device and inode before removing it or restoring the backup. An
  incomplete rollback can leave `.*.blip-backup` files for recovery.

Batch rollback is best effort. These helpers assume trusted parent directories,
do not lock paths against concurrent changes and do not provide crash durability.
Cleanup can fail after publication. Downloads streamed directly by a provider
and whole-directory moves have separate publication rules.

### File input cardinality

Choose file inputs from operation semantics:

- Single-artifact operations accept one explicit `inputPath`.
- Aggregate operations that combine several artifacts accept ordered
  `inputPaths`.
- One-to-many operations accept one input and an output directory.
- Directory inputs are supported only when their members form one aggregate
  result. Scanning is non-recursive unless explicitly documented.
- CLI globs are expanded by the caller's shell. Library APIs accept resolved
  paths and do not interpret glob syntax.
- Do not infer batch processing from a directory passed to a single-artifact
  operation. Add explicit batch behavior only for a concrete use case.

### Database and cache

SQLite setup is infrastructure, not a public capability. It uses Bun's native
`bun:sqlite` driver, strict binding, safe integers, foreign-key enforcement,
a bounded busy timeout, and disabled trusted schema behavior.

Each `createBlip()` instance shares one `SqliteCache` across `FetchService`,
`SearchService`, `NewsService`, `WeatherService`, and text-to-speech model catalog
discovery. The first cache read or write opens SQLite and initializes the schema.
If setup fails, the connection closes and the next access can retry. Each service
owns its namespace, TTL, key semantics, and refresh policy. Providers never read
or write the cache.

Library callers should call `blip.close()` after pending operations finish.
It releases the connection, is safe to repeat, and leaves an unused database
unopened. Later cache access throws instead of reopening the connection.

## Configuration

Configuration has three levels.

### Service configuration

Each service owns its configuration type and defaults in local `config.ts`.
Providers receive only the configuration they need.

### Environment discovery and parsing

`src/config/runtime-env.ts` discovers and loads the optional Blip environment
file without import side effects. `src/config/env.ts` validates merged
environment values.

Other modules must not repeatedly parse `process.env`, load environment
files, or discover credentials.

### Application configuration

`src/config/app.ts` combines validated environment values with service
defaults into `AppConfig`. Parsing configuration must not open databases,
spawn processes, make network requests, or create output directories.

The complete environment-variable reference belongs in
[configuration.md](configuration.md).

## Bootstrap

`src/bootstrap.ts` is the composition root. It:

- selects concrete provider implementations;
- injects provider and service configuration;
- connects providers, services, and workflows;
- returns the configured Blip object.

No dependency container, factory framework, registry, or plugin system is
needed. Direct construction keeps dependencies visible and type-safe.

## Errors

Use plain `Error` for failures callers only display or propagate.

Create a custom error only when an interface or caller needs distinct handling,
such as:

- missing local dependency;
- invalid external input;
- timeout;
- unsupported format;
- provider unavailable;
- partial multi-provider delivery.

Preserve useful context without exposing credentials, sensitive paths,
provider response bodies, or excessive subprocess output.

## Security boundaries

- Validate untrusted input in interfaces and provider request validators.
- Reject path traversal and option-shaped subprocess inputs.
- Preserve existing output unless overwrite is explicit.
- Treat cookie files, session files, tokens, and provider metadata as
  sensitive.
- Keep credentials in configuration, never command arguments for remote
  interfaces.
- Redact credential values and sensitive paths from errors.
- Use structured subprocess arguments.

Future HTTP and MCP interfaces must not expose arbitrary local credential or
output paths without a bounded policy.

## Import behavior

Importing a module must not:

- start a server;
- spawn a process;
- validate optional executable dependencies;
- print warnings;
- create directories;
- open a database;
- make network requests.

Checks happen when constructing or invoking the relevant capability, or through
an explicit diagnostics command. Heavy optional libraries should load lazily
when practical.

## User installation boundary

The package version is the CLI version. The standalone build embeds
`install.sh` so updates reuse the same verification and installation logic.
The installer reads the latest stable version, pins both downloads to its
tag, checks the binary digest and version, then invokes the verified binary
to install itself. Only the standalone build supports this internal step.
The user installer stages the binary next to the destination and replaces
managed executables by rename so a running process can finish on the old inode.

For a stable Linux x64 glibc build, run `bun run release:assets`. Publish
`dist/VERSION`, `dist/blip-linux-x64` and `dist/blip-linux-x64.sha256` together
under the matching `vX.Y.Z` GitHub release. VERSION contains the bare package
version. The checksum file contains only its binary’s lowercase SHA-256 digest.
The digest detects mismatched downloads. Both assets rely on the same
GitHub release publisher for authenticity.

Build and installation scripts own executable installation. Shared installation
code records exact owned paths so uninstall removes only Blip-managed files.
Optional agent skills use an explicit allowlist of supported home-directory
targets. Their paths and content hashes live in the same user installation
manifest as the binary and shell completions. Skill installation requires
an explicit command or the installer’s `--skill` flag.
Updates leave installed skills unchanged.
Configuration, credentials, data, caches, downloads, and generated output are
not installation artifacts and must survive uninstall.
Registered personal scripts under the XDG data directory are user data and must
also survive uninstall.

Installation commands belong in the README. Installed paths belong in
[configuration.md](configuration.md).

## Public exports

Feature `index.ts` files expose one capability's public surface and should
normally contain exports only.

Root `src/index.ts` exposes the package library surface. Keep internal
parsers, transport helpers, and construction details private unless callers
need them.

## Testing

Non-trivial logic leaves one focused runnable check.

Prefer:

- service tests with fake providers;
- provider tests for request construction and response parsing;
- workflow tests with fake services;
- interface tests for parsing and formatting;
- small fixtures only when inline data becomes unclear.

Exact verification requirements belong in [AGENTS.md](../AGENTS.md). README
lists the available development commands.

## Design rules

- Prefer Bun and web-standard APIs before dependencies.
- Build current use cases, not speculative extension systems.
- No plugin system, dependency container, registry, factory, event bus, or
  base class without a current need.
- No interface with one implementation unless it isolates a meaningful
  external boundary or enables a focused test.
- Keep providers independent from interface concerns.
- Keep outputs structured so every interface can serialize or display them.
- Prefer direct code and deletion over premature abstraction.

## Documentation maintenance

Update documentation in the same change when code changes:

- commands, options, or defaults: CLI help;
- user-visible behavior or limits: the capability guide;
- configuration or environment variables: configuration.md;
- new capabilities, providers, setup, or dependencies: README;
- download authentication: downloads.md;
- architecture or folder responsibilities: this document;
- provider or capability composition: this document;
- contributor policy: AGENTS.md;
- both behavior and design: update both at their respective levels.

Do not copy long sections between documents. Cross-link instead. Internal
refactors that preserve documented behavior and architecture require no
documentation update.
