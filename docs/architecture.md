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
│   ├── cache/
│   ├── process/
│   ├── files/
│   ├── http/
│   ├── database/
│   ├── installation/
│   └── errors/
├── interfaces/
│   ├── cli/
│   ├── http/
│   └── mcp/
├── config/
│   ├── runtime-env.ts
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
    ├── instaloader.ts
    └── yt-dlp.ts
```

Callers may use deterministic service selection or select a provider explicitly:

```ts
await blip.mediaDownloader.download({ url });
await blip.mediaDownloader.aria2c.download({ url });
await blip.mediaDownloader.ytDlp.download({ url });
await blip.mediaDownloader.instaloader.download({ url });
```

Automatic selection recognizes single Instagram `/p/`, `/reel/`, and `/tv/` URL forms first, then a narrow set of YouTube video URL forms, and otherwise uses aria2c. Explicit selection always wins. Do not probe the network merely to select a provider, and do not silently retry with another provider after failure.

Do not force providers with different capabilities into one oversized interface. aria2c uses a literal output filename, yt-dlp uses an output template and reports final paths after post-processing, and Instaloader may return several image/video paths for one carousel. yt-dlp and Instaloader expose different normalized metadata fields and credential types. Define provider-specific request, result, and operation types where behavior differs.

The shared `mediaDownloader.download()` method remains focused on downloads. Provider-specific operations such as `mediaDownloader.ytDlp.getMetadata()` and `mediaDownloader.instaloader.getMetadata()` may be exposed directly because their metadata contracts differ. Metadata operations print nothing themselves; they return structured data and optionally persist normalized JSON when `outputDir` is supplied. CLI, HTTP, and MCP adapters must call the same typed provider operation rather than rebuilding provider arguments.

Playlist and channel processing is not part of the current public capability. Known YouTube collection URLs are rejected, yt-dlp receives `--no-playlist`, and playlist-shaped metadata is rejected. Multi-video posts remain valid and may return several output paths.

Instagram collection processing is also outside the current public capability. Instaloader accepts only one `/p/`, `/reel/`, or `/tv/` URL. Profiles, hashtags, stories, highlights, feeds, and saved-post collections are rejected before spawning. Carousel posts remain valid and may return several output paths.

### Notifier providers

The notifier capability exposes Discord webhook and Telegram bot providers directly, plus a service for broadcast and explicit multi-provider delivery:

```ts
await blip.notifier.send({ content: "Download complete" });
await blip.notifier.send({
  content: "Download complete",
  providers: ["discord", "telegram"],
});
await blip.notifier.telegram.send({
  content: "Download complete",
  chatId: "123456789",
});
```

Omitted providers and `auto` mean every fully configured provider. Explicit provider lists are validated before dispatch, and automatic mode skips unconfigured providers. All selected providers are attempted concurrently. A partial failure returns provider-level outcomes through `NotificationSendError`; it does not retry through another provider or roll back successful deliveries.

The CLI exposes the same behavior through `blip notify <message>`. Automatic and multi-provider sends accept only common fields. Discord presentation overrides and Telegram chat overrides require exactly one explicit compatible provider. Webhook URLs and bot credentials come from application configuration and are not accepted as command arguments.

HTTP timeout and caller-cancellation composition live in `src/shared/http/fetch-with-timeout.ts`. Provider-specific payloads, status handling, authentication, and error wording stay inside each provider.

### Image generation provider

Image generation currently has one concrete provider, `VertexImageProvider`, exposed directly through the capability-neutral `blip.image` property:

```ts
await blip.image.generate({
  prompt: "Combine these references into one cinematic composition",
  model: "vertex/gemini-3.1-flash-image",
  images: [
    { content: Bun.file("subject.png"), fileName: "subject.png" },
    { content: Bun.file("setting.webp"), fileName: "setting.webp" },
  ],
});
```

The public operation remains `generate` whether the request contains only text or also reference images. Text-only requests call Bifrost's OpenAI-compatible `/v1/images/generations` endpoint with JSON. Requests containing images call its multipart `/v1/images/edits` transport internally with repeated `image[]` fields. Upstream endpoint vocabulary does not define Blip's capability vocabulary.

Supported inputs are PNG, JPEG, WebP, HEIC, and HEIF. Requests may contain up to 14 images, each no larger than 7 MB, matching the common documented Gemini image limits. Input order is preserved. The deployed multipart route accepts one or several references but ignores `aspect_ratio`; Blip rejects aspect selection when references are present rather than expose ineffective behavior.

Both verified routes return exactly one base64 PNG. Blip decodes and validates the PNG signature, returns the image as a Blob, and optionally persists it through the shared exclusive output-file helper. Supported models are the three configured Vertex Gemini aliases: `vertex/gemini-3-pro-image`, `vertex/gemini-3.1-flash-image`, and `vertex/gemini-3.1-flash-lite-image`. Blip exposes only aspect ratios shared by all three documented models for text-only requests. The gateway ignores `n`, accepted `seed` values were not deterministic, and the deployed generation endpoint rejects `image_size`, `temperature`, and `top_p`; none of those fields are part of the public contract.

No `ImageService` exists while one provider and one public operation exist. Masks, explicit reference roles, multiple outputs, and generation output-format selection remain deferred. The CLI groups image actions under `blip image`, exposing generation as `blip image generate <prompt>` without changing the library's capability-oriented `blip.image.generate()` API.

### Media processing providers

Deterministic local media transformations live under the separate `mediaProcessor` capability. `MediaProcessorService` coordinates operation-specific providers: Sharp handles deterministic image transforms and inspection, while local rembg and the remove.bg API implement background removal:

```ts
await blip.mediaProcessor.compress({ inputPath: "photo.jpg", quality: 75 });
await blip.mediaProcessor.convert({ inputPath: "photo.png", format: "webp" });
await blip.mediaProcessor.resize({ inputPath: "photo.jpg", width: 1280 });
await blip.mediaProcessor.crop({
  inputPath: "photo.jpg",
  left: 100,
  top: 50,
  width: 500,
  height: 500,
});
await blip.mediaProcessor.rotate({ inputPath: "photo.jpg", degrees: 90 });
await blip.mediaProcessor.removeBackground({
  inputPath: "portrait.jpg",
  provider: "removebg",
});
await blip.mediaProcessor.inspect({ inputPath: "photo.jpg" });
```

Sharp supports the JPEG, PNG, WebP, AVIF, and TIFF transformation surface. `RembgProvider` and `RemoveBgProvider` implement the narrow `ImageBackgroundRemover` contract. `MediaProcessorService` exposes `mediaProcessor.sharp`, `mediaProcessor.rembg`, and `mediaProcessor.removebg`, routes Sharp-only operations directly, and selects background removal through an explicit request provider, `BLIP_BACKGROUND_REMOVAL_PROVIDER`, or the sole usable provider. Ambiguous or unavailable selection fails before provider execution. Provider failure never triggers fallback.

Transform commands create derived sibling files by default. `--out <path>` selects an explicit destination, `--force` is valid only with `--out` and permits overwriting that destination, and `--replace` replaces the source artifact after a successful transform and cannot be combined with `--out`. Same-format replacement writes a temporary sibling and renames it over the source only after processing succeeds. Format-changing replacement writes the target extension first and then removes the old source, refusing to overwrite an existing target. Both background removal providers always target PNG; `image rmbg photo.jpg --replace` therefore writes `photo.png` successfully before deleting `photo.jpg`.

The CLI is organized by media type rather than mirroring internal service folders: `blip image compress`, `convert`, `resize`, `crop`, `rotate`, `rmbg`, and `inspect` all call `blip.mediaProcessor`, while `blip image generate` continues to call `blip.image`. This keeps user-facing image actions together without coupling AI generation to deterministic image transformation internally. The library keeps the semantic method name `removeBackground()` even though the compact CLI command is `image rmbg`.

Sharp is loaded lazily so unrelated commands do not initialize native image processing. `scripts/build.ts` replaces Sharp's indirect platform binding loader only for the compiled executable, embeds the current platform's native addon and libvips asset, and materializes them under `${XDG_CACHE_HOME:-~/.cache}/blip/sharp/<version>/<platform>/` before the first Sharp operation. This preserves the single-file `dist/blip` and user installation while giving the operating-system dynamic loader real filesystem paths for Sharp's native dependencies. Source and test execution continue to use Sharp's normal package loader.

rembg remains an external executable rather than being embedded into Blip. `RembgProvider` invokes the single-file `rembg i` operation with structured arguments, optionally passes a validated model name, and verifies that the temporary output is a PNG before committing it to the requested destination. The upstream default model is left unspecified so rembg owns that default. Upstream also owns ONNX model downloads and storage; Blip does not manage `U2NET_HOME` or delete rembg model data. `blip doctor` reports rembg as an optional local dependency.

`RemoveBgProvider` sends one multipart request to the remove.bg API with `image_file`, `size=auto`, `format=png`, and the configured API key header. It accepts only local files through the shared operation contract, exposes no remove.bg-specific styling controls, performs no retries, and returns no upstream response bodies in errors. PNG output inherits remove.bg's 10-megapixel limit. Shared background-removal output helpers own input and destination validation, PNG verification, temporary files, and atomic replacement for both providers.

### Search providers

The search capability exposes Serper, Tavily, and Exa directly and provides deterministic single-provider selection through `SearchService`:

```ts
await blip.search.search({
  query: "latest Bun release",
  provider: "serper",
  maxResults: 10,
});
await blip.search.tavily.search({
  query: "latest Bun release",
  maxResults: 5,
});
await blip.search.exa.search({
  query: "recent vector database benchmarks",
  searchType: "fast",
  category: "research-paper",
  country: "id",
  maxResults: 5,
});
```

The initial capability calls Serper's and Tavily's basic web-search endpoints plus Exa's direct Search API. Exa requests query-relevant highlights and supports `instant`, `fast`, or `auto` search, six specialized categories, and an optional two-letter country location bias. Exa deep modes, full text, summaries, answer output, domain and date filters, and the separate Contents API remain outside this operation. Results normalize titles, HTTP or HTTPS URLs, snippets, result positions, optional Tavily scores, and provider date text. Exa highlight scores are not mapped to result scores because they describe individual excerpts rather than whole-result relevance.

An explicit provider wins. Otherwise `BLIP_SEARCH_PROVIDER` is used. When no default is configured, the service selects the only provider with an API key; zero configured providers or several configured providers without a default are errors. Provider failures never trigger fallback, retries, merging, or deduplication through another provider.

The CLI exposes `blip search <query> [--provider serper|tavily|exa] [--limit <1-20>] [--type instant|fast|auto] [--category <category>] [--country <code>] [--json] [--out <path>] [--force]`. Exa-specific options require explicit Exa selection. Without `--json` or `--out`, the interface formats normalized terminal output. `--json` prints the normalized result to stdout. With `--out`, the service writes normalized JSON and returns the resolved path. API keys come only from application configuration.

### Translation provider

Translation currently has one concrete provider, `GoogleWebTranslationProvider`, exposed directly through the capability-neutral `blip.translation` property:

```ts
await blip.translation.translate({
  text: "Hello world",
  targetLanguage: "id",
});
```

The provider calls Google Translate's undocumented web endpoint without an API key. It accepts up to 5000 characters, defaults the source language to automatic detection, joins every translated response segment, and returns normalized source text, translated text, detected source language, target language, and `google-web` provider identity. Language tags receive syntax validation without a hardcoded catalog.

One translation performs one request. Blip does not batch, chunk, retry, cache, or fall back. Malformed successful responses fail explicitly. Transport errors omit source text, request URLs, and response bodies. Because the endpoint is undocumented, availability, limits, and response compatibility are not guaranteed.

No `TranslationService` exists while only one provider and one operation exist. A service should be added only when provider selection or real coordination becomes necessary. The CLI exposes `blip translate <text> --to <language> [--from <language>] [--json]` and prints translated text by default.

### News providers

The news capability is separate from general web search. It exposes keyword search and headline operations through `NewsService` using GNews, Currents, or NewsData:

```ts
await blip.news.search({
  query: "AI regulation",
  provider: "currents",
  maxResults: 10,
});
await blip.news.headlines({
  provider: "newsdata",
  category: "technology",
  country: "id",
});
```

`BLIP_NEWS_PROVIDER` supplies the optional default. Explicit selection wins. Otherwise the configured default is used, followed by the sole configured provider. Zero configured providers or several configured providers without a default are errors. Provider failures never trigger fallback, merging, or retry through another provider.

`BLIP_NEWS_LANGUAGE` and `BLIP_NEWS_COUNTRY` supply optional two-letter defaults for both operations. Explicit request values win. When neither a request nor configuration supplies a value, Blip omits the filter and lets the selected provider decide.

Search and headlines retain separate request and result types. GNews supports publication-date or relevance sorting. Currents and NewsData reject explicit sorting because their implemented endpoints do not expose the same ordering contract. GNews and Currents search support optional publication ranges. Date-only inputs normalize to UTC day boundaries, and full ISO 8601 timestamps normalize to UTC. GNews alone supports limiting keyword matching to `title`, `description`, or `content`. NewsData's implemented latest endpoint rejects arbitrary date ranges and search-field selection. Date ranges and search fields are search-only; headline requests reject them before provider access. GNews and NewsData support optional headline queries; Currents latest-news does not and rejects them.

GNews uses its search and top-headline endpoints. Currents uses V2 search and latest-news endpoints with canonical categories and bearer authentication. Currents maps `business`, `technology`, `entertainment`, `sports`, `science`, and `health` to its taxonomy; `world` and `nation` are rejected because no direct mapping exists. NewsData uses its latest endpoint for both operations and maps every shared category, including `nation` to `domestic` and `general` to `top`. NewsData keyword search therefore covers the provider's latest-news window rather than its archive endpoint.

The normalized contract excludes provider article-content blobs. It preserves article identifiers, titles, URLs, descriptions, images, publication timestamps, languages, authors, categories, source metadata, positions, and optional totals. Currents has no documented publisher object, so its source identity is derived from the article URL. After a provider response, `NewsService` removes exact repeated URLs and repeated publisher copies sharing a normalized title, source identity, and publication timestamp. It preserves the first-ranked copy and compacts positions. Provider totals remain unchanged because they describe the upstream result set. Deduplication may leave fewer articles than requested; the service does not make another provider request to refill removed entries. Each operation performs one request without pagination.

The CLI exposes `blip news search <query>` and `blip news headlines`, with `--provider gnews|currents|newsdata`, result limits, language and country filters, JSON output, and operation-specific sorting or category options. Search also accepts `--from` and `--to` for GNews and Currents plus `--in` for GNews search-field selection.

### Speech-to-text providers

Speech transcription accepts audio through a provider-neutral Blob contract and supports direct Groq plus 9Router:

```ts
await blip.speechToText.transcribe({
  audio: {
    content: Bun.file("recording.wav"),
    fileName: "recording.wav",
  },
  provider: "9router",
  model: "groq/whisper-large-v3",
  timestamps: ["segment"],
});
```

`SpeechToTextService` owns explicit/default/sole-provider selection, provider-specific default-model resolution, ambiguity handling, and requested-output postconditions. When Groq and 9Router are both usable, callers must set a default or select one explicitly. Provider failure never invokes the other provider.

`GroqSpeechToTextProvider` and `NineRouterSpeechToTextProvider` both use the OpenAI SDK for compatible multipart transport while retaining concrete provider identities, configuration, model validation, error wording, runtime response validation, and normalized results. OpenAI compatibility is a wire protocol detail rather than a public catch-all provider. 9Router keeps one public provider while small internal route modules adapt concrete `groq/*` and `dg/*` request and response differences.

The shared input is `{ content: Blob, fileName: string }`. CLI paths, HTTP multipart files, MCP resources or bounded base64 payloads, and downloaded files are interface or workflow concerns that must be converted into that input before calling the service. The service accepts audio only and does not download URLs, inspect remote resources, or extract audio from video.

The normalized output contains the selected provider and requested model, transcript text, optional language and audio duration, processing duration, and supported requested timestamps in integer milliseconds. Providers must return every requested timestamp collection, including an empty array for silence, or fail explicitly. Unrequested collections are omitted. Exact segmentation boundaries remain provider-defined.

Groq has a fixed validated model list and supports segment and word timestamps. 9Router accepts validated dynamic `groq/<model>` or `dg/<model>` route IDs without hardcoding every configured model suffix. Known model arrays feed CLI help only. The `groq/*` route sends JSON for plain transcripts and `verbose_json` for requested segments, rejects word timestamps, and normalizes Whisper-style segments. The `dg/*` route sends only the file, model, and optional language, parses the text JSON response, and rejects all timestamp requests until the route proves a stable timestamp contract. Blip sends one request to 9Router and does not select or expose its configured upstream accounts; routing or account fallback inside 9Router remains behind that provider boundary.

Translation, streaming, asynchronous jobs, diarization, confidence values, prompt hints, subtitle formatting, persistence, caching, batching, and media conversion remain separate future operations or workflows.

### Text-to-speech and audio playback

Text-to-speech accepts text and returns generated audio as a Blob. Direct Deepgram and 9Router share the same normalized service contract:

```ts
const models = await blip.textToSpeech.listModels({
  provider: "9router",
  route: "edge-tts",
  language: "id",
});

const speech = await blip.textToSpeech.synthesize({
  text: "Hello from Blip",
  provider: "deepgram",
  model: "aura-2-thalia-en",
  format: "mp3",
});
```

`DeepgramTextToSpeechProvider` owns authentication, Aura versus Flux endpoint selection, model syntax validation, route-specific options, output-format query mapping, HTTP status handling, binary response validation, and normalized Blob construction. Aura models use `/v1/speak`; Flux batch models use `/v2/speak`. Direct Deepgram exposes MP3, WAV, Ogg Opus, FLAC, and AAC, limits one synthesis request to 2000 characters, accepts Aura speed from 0.7 through 1.5, and rejects Flux batch speed before network access. Model listing reads current Aura entries from authenticated `/v1/models`; Flux uses a small built-in launch catalog because that endpoint currently omits Flux.

`NineRouterTextToSpeechProvider` calls `/v1/audio/speech` with `{ model, input }`, requests the binary response, and keeps 9Router account selection and fallback behind the provider boundary. Small route modules validate `edge-tts/<voice-id>`, `google-tts/<language-code>`, and `inworld/<model-id>/<voice-id>`. Edge and Inworld accept at most 2000 characters in Blip; Google accepts 200. All three verified routes return MP3 and reject speed before network access. Discovery reads Edge voices from the same dynamic Bing catalog used by 9Router, exposes Google's verified language list as built-in entries, and combines built-in Inworld model IDs with dynamic 9Router voices when available. Inworld voice-list failure becomes a catalog warning rather than deleting known models. NVIDIA NIM, OpenRouter, Local Device, and ElevenLabs routes remain unsupported because live verification did not prove a reliable contract.

`TextToSpeechService` selects an explicit, configured default, or sole usable provider for synthesis; resolves provider-specific default models; enforces provider identity and output format; and optionally persists returned bytes through the shared exclusive output-file helper. Model listing requires an explicit provider, delegates route discovery to that provider, and applies a provider-neutral exact language-name, code, or locale filter to structured catalog entries. Omitting `outputPath` performs no filesystem write, allowing HTTP, MCP, and workflows to consume the Blob directly. Supplying `outputPath` requires an extension matching the requested format and preserves existing files unless overwrite is explicit.

The CLI exposes `blip speak <text>` plus `blip speak --list-models --provider <provider>`. Listing accepts optional `--route`, `--language`, and `--json`; provider summaries stay compact while filtered listings show complete rows. Without `--out` or `--play`, synthesis supplies a generated path under `BLIP_TTS_OUTPUT_DIR`. `--out` supplies an explicit service path. `--play` calls the speak-and-play workflow instead of the service directly. Play-only synthesis leaves no persistent output; `--out --play` saves and plays one synthesis result.

`AudioPlayerService` is a standalone local capability with no provider abstraction. It receives a Blob and filename, writes a temporary file, invokes configured `ffplay` with display disabled and automatic exit, and removes the temporary directory in a `finally` block. Playback does not belong in the TTS provider because HTTP and MCP callers may never have access to a local audio device.

Streaming TTS, callbacks, pronunciation controls, text chunking, direct stream-to-player piping, automatic format conversion, and unverified 9Router routes remain separate future operations.

### Weather providers

The weather capability exposes current conditions, bounded upcoming hourly forecasts, and daily forecasts through `WeatherService`. Open-Meteo is the deterministic built-in default; WeatherAPI is available when its key is configured.

```ts
await blip.weather.current({
  target: { type: "place", query: "Makassar, Indonesia" },
});
await blip.weather.hourly({
  target: { type: "coordinates", latitude: -5.15, longitude: 119.43 },
  hours: 24,
});
await blip.weather.forecast({
  target: { type: "place", query: "Makassar, Indonesia" },
  provider: "weatherapi",
  days: 7,
});
```

Targets are discriminated place queries or coordinates. Public service requests may omit the target when `BLIP_WEATHER_LOCATION` is configured. An explicit place or coordinate target takes precedence over the configured default location; place and coordinate targets are mutually exclusive. Place queries remain provider-neutral: Open-Meteo resolves them through its geocoding endpoint, while WeatherAPI resolves them inside the weather request. Coordinates avoid ambiguous place selection.

The shared contract supports metric or imperial units, 1–168 upcoming hourly values, and 1–14 daily forecast days. Current values use `validAt` rather than `observedAt` because providers may combine model and station data differently. Conditions retain a normalized category plus provider code and text so unknown future provider codes remain representable.

Open-Meteo uses current, hourly, and daily variables from the forecast endpoint. Place requests require a preceding geocoding request; coordinate requests do not. An optional Open-Meteo key switches both calls to customer endpoints. WeatherAPI uses `current.json` for current conditions and `forecast.json` for hourly and daily operations. WeatherAPI credentials remain query parameters internally and must never appear in errors.

Provider selection is explicit, then `BLIP_WEATHER_PROVIDER`, then Open-Meteo. Selecting WeatherAPI without a configured key is an error. Provider failures never trigger fallback, merging, or comparison. Results include source attribution and a forecast disclaimer. No weather caching or SQLite persistence is implemented because provider retention and licensing rules differ.

The CLI exposes `blip weather current`, `blip weather hourly`, and `blip weather forecast`, with optional place arguments, coordinate targeting, provider and unit selection, bounded hour/day counts, and optional normalized JSON output. Omitting both place and coordinates requires `BLIP_WEATHER_LOCATION`.

### QR generation

QR generation is a standalone service with no provider abstraction:

```ts
await blip.qr.generate({ content: "https://example.com" });
await blip.qr.generate({
  content: "https://example.com",
  outputPath: "storage/qr/example.png",
});
```

Without an output path, the service returns terminal text and leaves printing to the interface. With an output path, it writes a PNG, creates parent directories, and refuses to replace an existing file unless `overwrite` is explicit. The CLI exposes the same behavior through `blip qr <content> [--out <path>] [--force]`.

QR has one implementation and no provider selection. QR and search share `src/shared/files/write-output-file.ts` for parent creation and explicit overwrite behavior while each service retains its own extension validation and error wording. QR generation alone is not a workflow because it coordinates no other service.

## Workflows

A workflow represents one user goal requiring several services.

Examples:

- synthesize speech, then play the returned audio;
- download a video, extract audio, then transcribe it;
- parse a document, store generated assets, then return metadata;
- read a URL, summarize it, then send a notification.

`SpeakAndPlayWorkflow` is the first concrete workflow. It calls `TextToSpeechService` once, then passes the returned Blob to `AudioPlayerService`. It preserves an optional output path so save-and-play does not synthesize twice or reread the saved file.

A single service call is not a workflow. Interfaces should call a service directly when no cross-service coordination exists. The `speak` CLI therefore calls `TextToSpeechService` normally and switches to `SpeakAndPlayWorkflow` only when `--play` is present.

## Shared code

`shared/` contains small technical helpers reused by multiple services.

Examples:

- subprocess execution with timeout and output capture;
- temporary-file lifecycle;
- path safety;
- MIME helpers;
- `fetch` timeout handling;
- exclusive output-file writing with parent-directory creation;
- persistent SQLite-backed TTL caching;
- common dependency errors.

Subprocess capture is limited to 16 MiB across stdout and stderr by default.
Callers may override it with `maxOutputBytes`. Termination caused by a timeout or
output limit sends SIGTERM first, then SIGKILL after a one-second grace period.

Code used by only one service stays in that service. Move it to `shared/` after reuse is real, not anticipated.

Avoid generic dumping grounds such as `utils.ts`.

### Cache infrastructure

`src/shared/cache/sqlite-cache.ts` provides persistent TTL storage for JSON-serializable values keyed by namespace and key. It receives an existing SQLite connection, creates its table when constructed, uses atomic upserts, and removes expired or malformed entries when read. It does not own or close the connection.

Services own cache policy, including keys, TTLs, refresh behavior, and whether an operation is cacheable. Providers and interfaces must not cache implicitly. Cache infrastructure remains unwired until a service has a concrete caching requirement.

### Database infrastructure

SQLite connection setup lives under `src/shared/database/` because it is persistence infrastructure, not a user-facing capability. The connection factory uses Bun's native `bun:sqlite` driver, creates parent directories for file-backed databases, enables strict parameter binding and safe integers, enforces foreign keys, applies a configured busy timeout, and disables trusted schema behavior. Its default file is `${XDG_DATA_HOME:-~/.local/share}/blip/blip.sqlite`; root configuration may override it through `BLIP_DATABASE_PATH`.

The connection is not constructed by `createBlip()` until a real service needs persistent data. Domain services will own their repository contracts and SQLite repository implementations. Database migrations, tables, repository abstractions, WAL mode, and lifecycle changes must follow a concrete persistent use case rather than precede one.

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
  maxResolution: number;
  commentLimit: number;
  cookiesFile?: string;
}

export interface InstaloaderConfig {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
  username?: string;
  sessionFile?: string;
}
```

### Environment discovery and parsing

`src/config/runtime-env.ts` discovers the optional Blip environment file without import side effects. It uses `BLIP_ENV_FILE` when explicitly set, otherwise `${XDG_CONFIG_HOME:-~/.config}/blip/.env`. A missing default file is ignored, while a missing explicit file fails. Values already present in the process environment take precedence, including values Bun loaded from a `.env` in the current working directory.

`src/config/env.ts` validates the merged environment. Other modules should not repeatedly parse `process.env` or load environment files.

### Application configuration

`src/config/app.ts` combines parsed environment values with service defaults into the complete application configuration. User-created downloads, generated images, and synthesized speech default to the current working directory; their environment variables may select another directory. The project `.env.example` sets `storage/*` overrides for development without changing source and compiled behavior. Database path and busy timeout are root infrastructure settings. Parsing them does not open a connection.

Speech-to-text configuration uses `BLIP_STT_PROVIDER`; direct Groq uses `BLIP_GROQ_API_KEY`, `BLIP_GROQ_STT_MODEL`, and `BLIP_GROQ_STT_TIMEOUT_MS`; 9Router uses `BLIP_9ROUTER_BASE_URL`, `BLIP_9ROUTER_API_KEY`, `BLIP_9ROUTER_STT_MODEL`, and `BLIP_9ROUTER_STT_TIMEOUT_MS`. A 9Router default model is optional when every request supplies an explicit 9Router model.

Text-to-speech uses `BLIP_TTS_PROVIDER`, `BLIP_TTS_OUTPUT_DIR`, the shared `BLIP_DEEPGRAM_API_KEY`, `BLIP_DEEPGRAM_TTS_MODEL`, and `BLIP_DEEPGRAM_TTS_TIMEOUT_MS`. 9Router TTS reuses `BLIP_9ROUTER_BASE_URL` and `BLIP_9ROUTER_API_KEY` plus `BLIP_9ROUTER_TTS_MODEL` and `BLIP_9ROUTER_TTS_TIMEOUT_MS`. A 9Router default model is optional when every request selects a route explicitly. Optional playback uses `BLIP_AUDIO_PLAYER_BINARY` and `BLIP_AUDIO_PLAYER_TIMEOUT_MS`. Provider credentials remain root configuration and are injected into service-local provider configuration.

Image generation uses `BLIP_BIFROST_BASE_URL`, `BLIP_BIFROST_API_KEY`, `BLIP_IMAGE_OUTPUT_DIR`, `BLIP_VERTEX_IMAGE_MODEL`, and `BLIP_VERTEX_IMAGE_TIMEOUT_MS`. Bifrost gateway authentication is injected into `VertexImageProvider`; the provider never reads environment variables directly.

Translation has no credential or provider-selection setting. `BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS` configures only the undocumented Google web request timeout.

`src/config/index.ts` exports the public configuration API.

## User installation

`scripts/build.ts` compiles the executable to `dist/blip` and embeds the platform-specific Sharp native runtime used by image processing. `scripts/install.ts` copies that executable to `~/.local/bin/blip`. Shared installation code records ownership under `${XDG_STATE_HOME:-~/.local/state}/blip/install.json` so source scripts and the installed CLI use the same removal rules.

`blip uninstall` removes only the recorded binary, manifest, and supported completion paths. Manifest paths are validated against exact Blip-owned locations before deletion. Configuration, credentials, SQLite data, caches, downloads, and generated output are preserved. System-wide installation and package-manager ownership remain outside the current installer.

## Bootstrap

`src/bootstrap.ts` is the composition root. It chooses concrete providers, supplies configuration, connects dependencies, and returns the configured Blip object.

```ts
const image = new VertexImageProvider(config.image.vertex);
const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
const instaloader = new InstaloaderProvider(config.mediaDownloader.instaloader);
const mediaDownloader = new MediaDownloaderService(aria2c, ytDlp, instaloader);
const deepgramTts = new DeepgramTextToSpeechProvider(config.textToSpeech.deepgram);
const nineRouterTts = new NineRouterTextToSpeechProvider(config.textToSpeech.nineRouter);
const textToSpeech = new TextToSpeechService(
  deepgramTts,
  nineRouterTts,
  config.textToSpeech,
);
const translation = new GoogleWebTranslationProvider(config.translation);
const audioPlayer = new AudioPlayerService(config.audioPlayer);
const speakAndPlay = new SpeakAndPlayWorkflow(textToSpeech, audioPlayer);
```

Providers must receive configuration through constructors or explicit arguments. They must not import the root application configuration directly. Optional cookie-file authentication is injected through yt-dlp configuration or an explicit local request. Optional Instaloader authentication uses an existing username-bound session file created outside Blip. Providers must not search browser profiles, discover credential files implicitly, accept passwords, or perform interactive login.

Bootstrap answers:

- Which provider implementation is used?
- Which configuration does it receive?
- Which repositories or other dependencies does a service receive?
- Which configured objects are exposed to callers?

## Interfaces

Interfaces are thin adapters.

CLI help is generated from declarative specifications colocated with command modules as `*.help.ts`. Shared resolver and renderer code lives under `src/interfaces/cli/help/` and handles root, nested, and topic help such as `blip news headlines --help` and `blip help download yt-dlp`. Help specifications describe commands only. Existing command modules remain responsible for parsing execution arguments and enforcing semantic compatibility rules.

They may:

- parse CLI arguments;
- validate HTTP or MCP input at the trust boundary;
- call a service or workflow;
- translate results and errors into interface-specific output.

They must not contain downloading, metadata mapping, processing, or workflow logic. Interface-specific flags such as `--meta` are translated into typed provider fields; raw yt-dlp argument arrays are not accepted.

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

Cookie files, Instaloader session files, and provider metadata JSON are sensitive local data. Never print credential contents, include credential paths in errors, commit them, or expose arbitrary credential paths through future remote HTTP or MCP interfaces. Process errors must redact configured cookie and session paths.

## Import behavior

Importing a module must not:

- start a server;
- spawn a process;
- validate every optional dependency;
- print warnings;
- create directories;
- connect to external services.

Dependency checks should happen when constructing or invoking the relevant capability, or through an explicit diagnostics command.

Blip's `doctor` command performs deeper checks such as resolving `aria2c`, `yt-dlp`, `instaloader`, and optional `ffplay`, then running their version commands. Missing ffplay is a warning because only `speak --play` needs it. Doctor also warns when yt-dlp cannot find `ffmpeg`, `ffprobe`, or a configured cookies file, or when Instaloader session configuration is incomplete or missing. It inspects local image generation, search, news, speech-to-text, text-to-speech, weather, Discord, and Telegram configuration without making provider requests or exposing credential values. Entirely absent optional integrations are warnings; credential-free Open-Meteo remains available without one. Inconsistent configuration, such as a selected provider without its required key or a partial Telegram pair, is a failure. Downloads, metadata extraction, and audio playback resolve their selected binaries immediately before execution. yt-dlp chooses its own supported JavaScript runtime; Blip does not force the application's Bun runtime into yt-dlp.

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
