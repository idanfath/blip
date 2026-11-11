# Blip

Blip is a personal toolbox for reusable utilities and automation. A capability is implemented once and can later be exposed through a library API, CLI, HTTP API, or MCP server.

The project is intentionally small and capability-driven.

This README is the user and operator guide. For code organization, dependency
rules, and contributor design guidance, read
[`docs/architecture.md`](docs/architecture.md).

## Requirements

- [Bun](https://bun.sh/)
- [`aria2c`](https://aria2.github.io/) for direct file downloads
- [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) for supported media sites
- [`Instaloader`](https://instaloader.github.io/) for Instagram images, videos, and carousel posts
- `ffmpeg` and `ffprobe` for audio/video inspection, conversion, compression, editing, and yt-dlp post-processing
- Ghostscript (`gs`) for PDF compression and page rendering
- [LibreOffice](https://www.libreoffice.org/) is optional for DOCX, PPTX, and XLSX conversion to PDF
- [`pdfcpu`](https://pdfcpu.io/) for PDF inspection, validation, metadata, page editing, image-to-PDF creation, merge, split, and rotation
- `ffplay` is optional for `blip speak --play`
- [`rembg`](https://github.com/danielgatis/rembg) is optional for `blip image rmbg`
- [`libheif`](https://github.com/strukturag/libheif) 1.21.2 or newer is optional for HEIC conversion; install `heif-dec` and `heif-enc` with HEVC codec support

Executables must be available on `PATH`, or configured with the environment variables below.

## Install

Install dependencies:

```bash
bun install
```

Build and install the standalone CLI under `~/.local/bin`:

```bash
bun run install-cli
```

Examples in this README use `bun run blip` from the source checkout. After
installation, use `blip` with the same arguments, such as `blip doctor` or
`blip search "latest Bun release"`.

Ensure `~/.local/bin` is on `PATH`. Remove the user installation with either command:

```bash
blip uninstall
bun run uninstall-cli
```

Uninstall removes the installed binary, its ownership manifest, and any shell
completion or agent skill files recorded by Blip. Configuration, credentials,
SQLite data, cache, downloads, and generated files are preserved.

Build without installing:

```bash
bun run build
```

The compiled executable is written to `dist/blip`. Sharp's platform-native addon and libvips runtime are embedded in that executable and are materialized lazily under `${XDG_CACHE_HOME:-~/.cache}/blip/sharp/` only when image processing is first used. Installation ownership is recorded under `${XDG_STATE_HOME:-~/.local/state}/blip/install.json`. External programs such as `aria2c`, `yt-dlp`, `instaloader`, `ffplay`, `rembg`, `heif-dec`, and `heif-enc` remain separate runtime dependencies.

Bun loads a `.env` file from the current working directory. Blip also loads `${XDG_CONFIG_HOME:-~/.config}/blip/.env` when present, or the explicit file selected by `BLIP_ENV_FILE`. Values already present in the process environment, including a current-directory `.env`, override the Blip config file. A missing default XDG file is ignored; a missing explicit `BLIP_ENV_FILE` is an error.

Generated images, generated videos, downloads, and synthesized speech default to the current working directory. The repository `.env.example` overrides those defaults with `storage/*` paths for development.

## Help

Blip provides hierarchical command help from declarative command specifications:

```bash
bun run blip --help
bun run blip help news
bun run blip news headlines --help
bun run blip help download yt-dlp
bun run blip help download instaloader
```

Command help lists arguments, options, allowed values, defaults, notes, and examples. Provider-specific download topics expose the complete supported metadata-field lists.

## Agent skills

After installing the user CLI with `bun run install-cli`, Blip can install
optional agent instructions separately. Automatic mode inspects supported
home-directory targets and prompts before writing. Pass an explicit target for
non-interactive use:

```bash
blip skill install
blip skill install --target agents
blip skill uninstall --target agents
```

The initial supported target is Agent Skills under `~/.agents/skills`. Unknown
or undetected targets are rejected. Installed paths and content hashes are
recorded in Blip's user installation manifest. A modified skill is preserved by
`blip skill uninstall` unless `--force` is supplied; the top-level
`blip uninstall` removes every tracked Blip installation artifact.

No skill is installed with `install-cli`. The separately installed bundled
skill teaches agents to discover the installed CLI through `blip help`, choose
the correct command group, prefer structured output when supported, preserve
existing files, and avoid exposing credentials or inventing provider fallback.

## Script registry

Blip keeps reusable personal scripts and multi-file script packages under
`${XDG_DATA_HOME:-~/.local/share}/blip/scripts`. The folder is transparent: each
registered name owns a directory containing copied files and a generated
`script.json` manifest. Override the root with `BLIP_SCRIPT_DIR`.

Register one file. Copying is the default, so the original remains untouched:

```bash
blip script add ./check-news.ts \
  --name check-news \
  --title "Check news" \
  --description "Fetch recent news by topic" \
  --usage "[--topic <name>] [--limit <number>]" \
  --example "--topic technology --limit 12"
```

Register a multi-file package and select its entrypoint explicitly:

```bash
blip script add ./competitor-checker \
  --entry main.py \
  --runtime python3
```

Use `--move` only when the source should be removed after a complete successful
registration; source and registry must be on the same filesystem. Supported
runtimes are `bun`, `python3`, and `bash`. Blip detects
`.ts`, `.js`, `.mjs`, `.cjs`, `.py`, `.sh`, and `.bash` files plus recognized
Bun, Python, and Bash shebangs. A directory with several possible root
entrypoints requires `--entry`. Blip never installs script dependencies.

Discover and inspect scripts without executing them:

```bash
blip script list
blip script list --json
blip script show check-news
blip script show check-news --json
blip script path check-news
```

Run with ordinary positional arguments or flags. Everything after the
registered name belongs to the script; a conventional first `--` is accepted
but not required:

```bash
blip script run check-news technology 12
blip script run check-news --topic technology --limit 12
blip script run check-news -- --help
```

stdin, stdout, stderr, working directory, inherited environment, and child exit
status behave normally:

```bash
blip script run ask-name
printf 'technology\nbusiness\n' | blip script run check-news
blip script run analyze < products.json
```

Use `blip help script run` for Blip help. `--help` after a registered name is
forwarded to that script. Execution uses a structured argument array without a
shell. Registration rejects path traversal, symlinks, devices, sockets, FIFOs,
manifest collisions, and duplicate names. It stages complete copies before
committing them and never overwrites a registered package.

Remove only the managed package:

```bash
blip script remove check-news
```

Script registry data is user data and survives `blip uninstall`.

## Doctor

Check external dependencies:

```bash
bun run blip doctor
```

The command checks `aria2c`, `yt-dlp`, `instaloader`, FFmpeg, ffprobe, Ghostscript, pdfcpu, and optional `rembg` versions and capabilities. Missing `ffmpeg`, `ffprobe`, Ghostscript, pdfcpu, `ffplay`, `rembg`, a configured yt-dlp cookies file, or a configured Instaloader session file is reported as a warning when the missing dependency affects only optional behavior.

Doctor also reports local configuration status for image generation, video generation, background removal, web fetch and crawl, document parsing, search, news, speech-to-text, text-to-speech, weather, Discord, and Telegram providers without contacting external APIs or printing credential values. Entirely absent optional integrations are warnings. Credential-free Open-Meteo remains available without a warning. A selected provider without required configuration and partial Telegram configuration are failures.

## Image generation

Configure Bifrost with `BLIP_BIFROST_API_KEY`. Blip defaults to the supplied gateway at `https://llm.notpa.id/v1`, saves CLI output in the current working directory unless `BLIP_IMAGE_OUTPUT_DIR` is set, and uses `vertex/gemini-3.1-flash-image` unless another supported model is selected.

Generate one PNG from text:

```bash
bun run blip image generate "A small red cabin in a snowy forest"
```

Select a model and aspect ratio for text-only generation:

```bash
bun run blip image generate "A geometric blue poster" \
  --model vertex/gemini-3-pro-image \
  --aspect 16:9
```

Use one or several reference images while keeping the same generate operation:

```bash
bun run blip image generate "Place this product in a modern studio" \
  --image product.png

bun run blip image generate "Combine the subject and setting" \
  --image subject.png \
  --image setting.webp
```

Write to an explicit path and print normalized metadata:

```bash
bun run blip image generate "A minimal botanical illustration" \
  --out storage/images/botanical.png \
  --json
```

Supported models are `vertex/gemini-3-pro-image`, `vertex/gemini-3.1-flash-image`, and `vertex/gemini-3.1-flash-lite-image`. Blip exposes the aspect ratios shared by all three models: `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `4:5`, `5:4`, `9:16`, `16:9`, and `21:9`.

Text-only requests use Bifrost's `/v1/images/generations` endpoint. Requests with reference images use its multipart image endpoint internally while remaining `generate` operations in Blip. Up to 14 PNG, JPEG, WebP, HEIC, or HEIF inputs are accepted, with a 7 MB limit per image. Input order is preserved. The deployed multipart route ignores `aspect_ratio`, so `--aspect` and `aspectRatio` are rejected when reference images are present.

Both routes return one base64-encoded PNG in the verified deployment. Blip requests `b64_json` internally, validates the PNG bytes, and rejects responses containing zero or several images. `n` is not exposed because the gateway ignores it for the verified Gemini models. `seed` is not exposed because repeated requests were not deterministic. `image_size`, `temperature`, and `top_p` are not exposed because the deployed endpoint rejects them.

The library returns the generated image as a Blob and writes it only when `outputPath` is supplied:

```ts
const generated = await blip.image.generate({
  prompt: "Combine these references into one cinematic composition",
  model: "vertex/gemini-3.1-flash-image",
  images: [
    { content: Bun.file("subject.png"), fileName: "subject.png" },
    { content: Bun.file("setting.webp"), fileName: "setting.webp" },
  ],
});

await Bun.write("composition.png", generated.image);
```

## Image processing

Blip uses Sharp for deterministic image transforms. Background removal supports the local rembg CLI and the remove.bg API. Sharp supports JPEG, PNG, WebP, AVIF, and TIFF through the image-oriented CLI namespace:

```bash
bun run blip image compress photo.jpg --quality 75
bun run blip image convert photo.png --to webp
bun run blip image convert photo.heic --to png
bun run blip image convert photo.jpg --to heic
bun run blip image resize photo.jpg --width 1280
bun run blip image crop photo.jpg --left 100 --top 50 --width 500 --height 500
bun run blip image rotate photo.jpg --degrees 90
bun run blip image rmbg portrait.jpg
bun run blip image rmbg portrait.jpg --provider rembg
bun run blip image rmbg portrait.jpg --provider removebg
bun run blip image rmbg anime.png --model isnet-anime
bun run blip image inspect photo.jpg
bun run blip image inspect photo.jpg --json
```

Transform commands create a derived sibling file by default, such as `photo-compressed.jpg`, `photo-resized.jpg`, or `photo-rotated.jpg`. Conversion uses the target extension, such as `photo.png` to `photo.webp`. Background removal always produces PNG and defaults to `<source>-rmbg.png` so transparency can be preserved.

Use `--out <path>` for an explicit destination. Existing explicit destinations are preserved unless `--force` is also supplied. Use `--replace` instead of `--out` to replace the source artifact after a successful transformation. Same-format replacement writes a temporary sibling first, then renames it over the source. Format-changing operations write the new extension first and remove the old source only after the operation succeeds; `image rmbg --replace` therefore turns a non-PNG source into a PNG sibling and removes the original only after rembg succeeds.

The library exposes the same operations under `blip.mediaProcessor`:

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

`resize` accepts `cover`, `contain`, `fill`, `inside`, or `outside` when both target dimensions are present. `compress` and `convert` accept quality values from 1 through 100. PNG quality enables Sharp's palette quantization; compression without an explicit PNG quality uses lossless zlib compression.

HEIC conversion is deliberately narrow: HEIC input may become JPEG or PNG, and JPEG or PNG input may become HEIC. Selection is automatic from the `.heic` input extension or `--to heic`; there is no conversion provider flag and provider failure never falls back. `--quality` controls HEIC encoding and HEIC-to-JPEG output. HEIC-to-PNG rejects `--quality` because libheif defines that option only for JPEG decoding. Other HEIC operations and direct HEIC conversion to WebP, AVIF, or TIFF are unsupported.

Install current libheif command-line tools through the operating system package manager, then use `blip doctor` to check the decoder, encoder, and installed HEVC codecs. Package names and codec availability vary by distribution. `heif-dec` is the default decoder; compatible installations exposing `heif-convert` may select it explicitly with `BLIP_LIBHEIF_DECODER_BINARY=heif-convert`. Blip never auto-detects or falls back to that legacy name.

HEIC conversion is not a lossless metadata round trip. EXIF, XMP, thumbnails, depth data, auxiliary images, HDR information, and higher bit depth may be discarded. JPEG cannot preserve transparency; choose PNG when alpha matters. Files that make libheif emit several primary images are rejected. Auxiliary items that the decoder does not emit are ignored. Blip keeps libheif security limits enabled and preserves the source when conversion fails.

Provider selection follows explicit `--provider`, configured `BLIP_BACKGROUND_REMOVAL_PROVIDER`, then the sole usable provider. If local rembg and configured remove.bg are both usable without a selection, Blip reports ambiguity. A provider failure never triggers fallback. Both providers produce PNG so transparency and output behavior remain consistent.

Local background removal requires the `rembg` executable on `PATH`. Install rembg separately with the CPU, NVIDIA GPU, or ROCm backend appropriate for the machine. Blip exposes rembg's local no-extra-parameter models through `--model`; model selection requires the rembg provider. rembg downloads local ONNX models on first use and owns their storage.

API background removal requires `BLIP_REMOVEBG_API_KEY`. Blip uploads the local image directly to the remove.bg API, requests PNG output, validates the returned bytes, and applies the same exclusive output and atomic replacement behavior as local rembg. remove.bg limits PNG output to 10 megapixels. API response bodies and credentials are never included in errors.

## Video generation

Video generation uses the same Bifrost gateway credential as image generation. Configure `BLIP_BIFROST_API_KEY`; Blip defaults to `https://llm.notpa.id/v1`, writes CLI output to the current working directory unless `BLIP_VIDEO_OUTPUT_DIR` is set, and uses `vertex/veo-3.1-fast` by default.

Generate a four-second landscape MP4:

```bash
bun run blip video generate "Waves rolling onto a black-sand beach at sunset"
```

Choose one of the verified Bifrost Veo aliases, a supported duration, and portrait output:

```bash
bun run blip video generate "Night traffic flowing through a neon city" \
  --model vertex/veo-3.1-lite \
  --seconds 8 \
  --aspect 9:16 \
  --out city.mp4
```

Supported aliases are `vertex/veo-3.1`, `vertex/veo-3.1-fast`, and `vertex/veo-3.1-lite`. Bifrost resolves the alias to its configured Vertex deployment. Duration is `4`, `6`, or `8` seconds. Aspect ratio is `16:9` or `9:16`; Blip sends those as `1280x720` and `720x1280` respectively. Provider or virtual-key access may differ by alias, and Blip does not fall back to another model after a failure.

Bifrost video generation is asynchronous. Blip creates one job, polls until it completes or fails, downloads the generated content, validates the MP4 signature, and writes only the completed video. `--force` requires `--out`; otherwise an existing destination is preserved. `--json` prints normalized metadata without video bytes.

The library returns the generated video as a Blob and writes it only when `outputPath` is supplied:

```ts
const generated = await blip.video.generate({
  prompt: "Slow aerial drift over a misty pine forest",
  model: "vertex/veo-3.1-fast",
  seconds: 4,
  aspectRatio: "16:9",
});

await Bun.write("forest.mp4", generated.video);
```

Text-to-video is the initial surface. Image references, negative prompts, seeds, explicit audio controls, higher resolutions, remixing, and video-to-video generation remain outside the capability until a concrete use case is needed.

## Audio and video processing

Blip uses FFmpeg and ffprobe through separate `audio` and `video` commands. Inspect one local file:

```bash
bun run blip video inspect recording.mp4
bun run blip audio inspect song.flac --json
```

Inspection returns bounded, normalized container, duration, size, bitrate, and stream information. It does not expose the complete raw ffprobe payload.

Convert video to MP4 or WebM:

```bash
bun run blip video convert recording.mkv --to mp4
bun run blip video convert recording.mp4 --to webm
```

MP4 uses H.264 video and optional AAC audio. WebM uses VP9 video and optional Opus audio. Video conversion selects the first non-cover-art video and optional first audio stream.

Convert audio, including extracting the first audio stream from video:

```bash
bun run blip audio convert recording.mp4 --to mp3
bun run blip audio convert song.wav --to m4a
bun run blip audio convert song.wav --to opus
bun run blip audio convert song.wav --to flac
bun run blip audio convert song.wav --to wav
bun run blip audio convert recording.mp4 --to wav --trim-silence --out trimmed.wav
```

Audio targets are MP3, M4A, Opus, FLAC, and WAV. Audio conversion selects the
first audio stream. `--trim-silence` removes leading and trailing silence while
preserving internal pauses. It uses the same -50 dB, 0.1-second detection preset
and 0.05-second edge padding as transcription preprocessing. Video, subtitles,
data streams, and attachments are not copied. The command namespaces classify
user intent and output; both use the same media-processing service and FFmpeg
provider internally.

Trim an audio range by re-encoding to an explicit output format. Times accept
seconds, `[HH:]MM:SS[.sss]`, or suffixes such as `30s` and `20m`:

```bash
bun run blip audio trim recording.wav \
  --start 30s \
  --end 20m \
  --to flac \
  --out excerpt.flac
```

Split supported audio while preserving its format. Fixed splitting cuts exactly
at the requested maximum duration:

```bash
bun run blip audio split speech.flac --duration 20m
```

`silence-before` searches backward from each target for qualifying silence and
normally splits at its midpoint. When the target already lies inside silence, it
uses the target itself. It never exceeds `--duration` and falls back to the exact
target when no silence is found in the search window:

```bash
bun run blip audio split speech.flac \
  --duration 20m \
  --strategy silence-before \
  --search-window 90s \
  --min-silence 700ms \
  --silence-threshold -50 \
  --out-dir chunks
```

Without `--out-dir`, parts go to `<source-name>-parts` beside the input. The
directory may already exist and unrelated files remain untouched. Planned part
or `manifest.json` collisions fail unless `--force` is used; force overwrites
only those colliding targets. Old unlisted files remain untouched, so consumers
must use the always-written manifest as the authoritative ordered part list and
source-time offset map. `--json` prints that same manifest to stdout.

Compress any input containing video to MP4:

```bash
bun run blip video compress recording.mov
bun run blip video compress recording.mp4 --level light
bun run blip video compress recording.mp4 --level strong
```

Compression levels are `light`, `balanced`, and `strong`; `balanced` is the default. They use fixed H.264 CRF and AAC bitrate presets. Stronger compression trades quality for size. This is quality-based compression, not a target-file-size promise. Blip validates the completed MP4 and commits it only when it is smaller than the input.

Accurately trim video by re-encoding the selected range. Times accept seconds or `[HH:]MM:SS[.sss]`; MP4 is the default target:

```bash
bun run blip video trim recording.mp4 --start 00:01:20 --end 00:02:10
bun run blip video trim recording.mkv --start 15.5 --end 45 --to webm
```

Trim requires both timestamps and rejects reversed or out-of-range values. Input seeking uses FFmpeg's accurate transcoding path. MP4 uses the existing H.264/AAC preset and WebM uses VP9/Opus. Stream-copy trimming is intentionally unavailable because cuts would depend on keyframe placement.

Resize video while preserving its aspect ratio. Provide one even dimension or
an even width-and-height bounding box; MP4 is the default target:

```bash
bun run blip video resize recording.mp4 --width 1280
bun run blip video resize recording.mkv --width 1280 --height 720 --to webm
```

Crop an exact pixel rectangle. Crop width and height must be positive even
integers, and the complete rectangle must fit within the source video:

```bash
bun run blip video crop recording.mp4 \
  --left 100 --top 50 --width 1280 --height 720
```

Rotate clockwise by any non-negative number of degrees. Quarter turns use
exact transposition or flips. Other angles expand the even-sized canvas to
avoid clipping and fill uncovered pixels with black:

```bash
bun run blip video rotate recording.mp4 --degrees 90
bun run blip video rotate recording.mp4 --degrees 45 --to webm
```

Resize, crop, and rotate re-encode the first non-cover-art video stream and
optional first audio stream with the same deterministic MP4 or WebM presets as
video conversion. Subtitles, data streams, and attachments are not copied.

Remux compatible streams into another container without re-encoding:

```bash
bun run blip video remux recording.mkv --to mp4
bun run blip video remux recording.mp4 --to mkv
bun run blip audio remux song.webm --to mkv
```

Remux targets are `mp4`, `mkv`, and `webm`. Every input stream is copied and validated. The operation is fast and lossless, but fails if the target container cannot represent any input codec or stream. It never falls back to conversion.

Extract one JPEG or PNG video frame at a timestamp. JPEG is the default:

```bash
bun run blip video thumbnail recording.mp4 --at 30
bun run blip video thumbnail recording.mp4 --at 00:01:15.5 --to png
```

Transforms use the same destination rules as image processing: `--out` selects an explicit path, `--force` permits replacing that explicit destination, and `--replace` safely replaces the source only after successful processing. Without those flags, conversion and remux use the target extension, compression creates `<source>-compressed.mp4`, trim creates `<source>-trimmed.<format>`, resize creates `<source>-resized.<format>`, crop creates `<source>-cropped.<format>`, rotate creates `<source>-rotated.<format>`, and thumbnail creates `<source>-thumbnail.jpg` or `.png`. Thumbnail does not support `--replace`. Existing outputs are preserved. Temporary files are removed after success or failure.

FFmpeg and ffprobe are external runtime dependencies. Blip exposes no raw FFmpeg arguments, custom codecs, filter graphs, hardware encoding, or silent software/hardware fallback in this first surface.

The library exposes these operations through `mediaProcessor`:

```ts
const inspection = await blip.mediaProcessor.inspectMedia({
  inputPath: "recording.mp4",
});

await blip.mediaProcessor.convertMedia({
  inputPath: "recording.mkv",
  format: "mp4",
});

await blip.mediaProcessor.compressMedia({
  inputPath: "recording.mp4",
  level: "balanced",
});

await blip.mediaProcessor.trimMedia({
  inputPath: "recording.mp4",
  startSeconds: 80,
  endSeconds: 130,
});

await blip.mediaProcessor.remuxMedia({
  inputPath: "recording.mkv",
  format: "mp4",
});

await blip.mediaProcessor.thumbnailMedia({
  inputPath: "recording.mp4",
  timestampSeconds: 30,
});

await blip.mediaProcessor.resizeMedia({
  inputPath: "recording.mp4",
  width: 1280,
});

await blip.mediaProcessor.cropMedia({
  inputPath: "recording.mp4",
  left: 100,
  top: 50,
  width: 1280,
  height: 720,
});

await blip.mediaProcessor.rotateMedia({
  inputPath: "recording.mp4",
  degrees: 90,
});
```

## PDF processing

PDF operations live under the dedicated document-processing capability rather than the image/audio/video media processor. Ghostscript handles PDF compression and page rendering; pdfcpu handles inspection, validation, metadata, image-to-PDF creation, and structural PDF edits. Both are external executables and are selected deterministically by operation, with no provider flag or fallback.

Compress a PDF with Ghostscript:

```bash
bun run blip pdf compress report.pdf
bun run blip pdf compress scan.pdf --level strong
bun run blip pdf compress report.pdf --out smaller.pdf
bun run blip pdf compress report.pdf --replace
```

Compression levels are `light`, `balanced`, and `strong`; `balanced` is the default. Blip uses its own explicit image downsampling settings instead of Ghostscript's broad `PDFSETTINGS` presets. Color and grayscale image limits are 200 DPI for `light`, 150 DPI for `balanced`, and 96 DPI for `strong`; monochrome limits are 600, 300, and 200 DPI respectively. Compression writes to `<source>-compressed.pdf` by default and commits the result only when Ghostscript produces a valid PDF smaller than the input.

Render PDF pages to PNG or JPEG with Ghostscript:

```bash
bun run blip pdf render report.pdf
bun run blip pdf render report.pdf --pages 1-3 --dpi 200
bun run blip pdf render photos.pdf --format jpeg --quality 90 --dir rendered-pages
```

Rendering defaults to PNG at 150 DPI. JPEG defaults to quality 90 and is lossy, so PNG is usually preferable for text-heavy pages. `--pages` uses Ghostscript page-list syntax. Without `--dir`, output goes to a new `<source>-rendered` sibling directory. Rendered images are named `page-001.png`, `page-002.png`, and so on by output order; when a page subset is selected, those numbers are not the original PDF page numbers. The output directory must not already exist, and every image is signature-validated before the temporary directory is committed.

Inspect normalized PDF structure and metadata:

```bash
bun run blip pdf inspect report.pdf
bun run blip pdf inspect report.pdf --json
```

Inspection reports the PDF version, page count and page sizes, file size, common metadata, keywords, custom properties, encryption, linearization, bookmarks, forms, and signatures.

Validate a PDF with pdfcpu. Relaxed validation is the default; strict mode checks specification compliance more aggressively:

```bash
bun run blip pdf validate report.pdf
bun run blip pdf validate report.pdf --strict
```

Validation is read-only. A rejected document exits through the normal CLI error path rather than returning a false success value.

Read or edit metadata:

```bash
bun run blip pdf metadata report.pdf
bun run blip pdf metadata report.pdf --json

bun run blip pdf metadata set report.pdf \
  --title "Quarterly report" \
  --author "Acme" \
  --keyword finance \
  --keyword internal \
  --property dept=ops

bun run blip pdf metadata remove report.pdf --author --keywords
bun run blip pdf metadata remove report.pdf --all --replace
```

Metadata editing exposes Title, Author, Subject, keywords, and custom properties. Repeated `--keyword` values replace the existing keyword set when supplied. Repeated `--property name=value` values set or replace those custom properties without removing unrelated properties. `metadata remove --all` removes Title, Author, Subject, all custom pdfcpu properties, and all keywords; Producer, Creator, and date fields are reported for inspection but are not managed by this command. Metadata edits use the same temporary-PDF commit path as other mutating operations.

Keep selected pages in a new PDF, remove selected pages, or construct an explicit page sequence:

```bash
bun run blip pdf extract report.pdf --pages 1-3,7
bun run blip pdf remove report.pdf --pages 2,5 --replace
bun run blip pdf reorder report.pdf --pages 3,1,2,4-8 --out reordered.pdf
```

`extract` keeps only the selected pages and never replaces the source. Without `--out`, it writes `<source>-extracted.pdf`. `remove` writes `<source>-removed.pdf` by default, and `reorder` writes `<source>-reordered.pdf`. Remove and reorder support `--replace` after successful processing.

Create a PDF from image files, directories, shell-expanded globs, or mixtures of them:

```bash
bun run blip pdf create pages/ --out book.pdf
bun run blip pdf create cover.jpg pages/ --out book.pdf
bun run blip pdf create *.jpg --out scans.pdf
```

Supported image inputs are JPG/JPEG, PNG, TIFF, and WebP. Explicit files preserve argument order. Each directory is scanned non-recursively, unsupported files are ignored, and supported images are naturally sorted by filename so `1.jpg`, `2.jpg`, and `10.jpg` remain in numeric order. Each imported image becomes a PDF page; multi-page TIFF behavior is delegated to pdfcpu.

Merge two or more PDFs in argument order:

```bash
bun run blip pdf merge cover.pdf chapter-1.pdf chapter-2.pdf \
  --out book.pdf
```

Split into fixed page spans. A span of one page is the default:

```bash
bun run blip pdf split report.pdf
bun run blip pdf split report.pdf --span 5 --dir report-parts
```

Without `--dir`, split output is written to a new `<source>-split` sibling directory. The destination directory must not already exist; pdfcpu writes into a temporary sibling directory first and Blip commits it only after every produced PDF is validated.

Rotate all pages or a pdfcpu page selection by a non-zero multiple of 90 degrees:

```bash
bun run blip pdf rotate scan.pdf --degrees 90
bun run blip pdf rotate scan.pdf --degrees 180 --pages odd --replace
bun run blip pdf rotate scan.pdf --degrees -90 --pages 1-3,5
```

Compression, metadata set/remove, remove, reorder, and rotation use the same destination rules as media transforms: `--out` selects an explicit `.pdf` path, `--force` permits replacing that explicit destination, and `--replace` safely replaces the source after successful processing. Extract supports `--out` and `--force` but intentionally not `--replace`. Create and merge require `--out`. Render and split write new directories that must not already exist. pdfcpu runs with its configuration directory disabled and network access disabled so Blip behavior does not depend on a user's pdfcpu configuration or remote resources.

The same capability is available through TypeScript:

```ts
await blip.documentProcessor.compress({
  inputPath: "report.pdf",
  level: "balanced",
});

await blip.documentProcessor.render({
  inputPath: "report.pdf",
  pages: "1-3",
  dpi: 200,
});

const inspection = await blip.documentProcessor.inspect({
  inputPath: "report.pdf",
});

await blip.documentProcessor.validate({
  inputPath: "report.pdf",
  mode: "strict",
});

const metadata = await blip.documentProcessor.metadata({
  inputPath: "report.pdf",
});

await blip.documentProcessor.setMetadata({
  inputPath: "report.pdf",
  title: "Quarterly report",
  keywords: ["finance", "internal"],
  properties: { dept: "ops" },
});

await blip.documentProcessor.removeMetadata({
  inputPath: "report.pdf",
  author: true,
  keywords: true,
});

await blip.documentProcessor.extract({
  inputPath: "report.pdf",
  pages: "1-3,7",
});

await blip.documentProcessor.remove({
  inputPath: "report.pdf",
  pages: "2,5",
});

await blip.documentProcessor.reorder({
  inputPath: "report.pdf",
  pages: "3,1,2",
});

await blip.documentProcessor.create({
  inputPaths: ["cover.jpg", "pages/"],
  outputPath: "book.pdf",
});

await blip.documentProcessor.merge({
  inputPaths: ["cover.pdf", "chapter.pdf"],
  outputPath: "book.pdf",
});

await blip.documentProcessor.split({
  inputPath: "book.pdf",
  span: 10,
});

await blip.documentProcessor.rotate({
  inputPath: "scan.pdf",
  degrees: 90,
  pages: "odd",
});
```

OCR, forms, annotations, encryption, signing, watermarking, and the rest of
pdfcpu's command surface remain outside this capability for now.

## Office conversion

Convert one DOCX, PPTX, or XLSX file to PDF with local LibreOffice:

```bash
bun run blip office convert report.docx --to pdf
bun run blip office convert slides.pptx --to pdf --out deck.pdf
bun run blip office convert budget.xlsx --to pdf --out budget.pdf --force
```

Without `--out`, output is written beside the source as `<source-name>.pdf`.
Existing outputs are preserved. `--force` requires an explicit `--out`; source
office files are never replaced. LibreOffice runs headlessly with a fresh
temporary user profile for each conversion, so active desktop LibreOffice
sessions and concurrent Blip conversions do not share profile locks or settings.
Blip validates the produced PDF before atomically committing it and cleans all
temporary profile and conversion files after success or failure. There is no
provider flag or fallback.

The same operation is available through TypeScript:

```ts
await blip.documentProcessor.convertOfficeToPdf({
  inputPath: "report.docx",
  outputPath: "report.pdf",
});
```

## Document parsing

Document parsing is separate from PDF processing. Processing mutates or renders
files; parsing converts one local file into normalized Markdown, text, pages,
and optional embedded images. Blip supports three providers:

- `llamaparse`: hosted Llama Cloud V2 parsing with rich structure
- `paddleocr`: hosted Baidu AI Studio PaddleOCR-VL-1.6 parsing for PDFs and images
- `markitdown`: local conversion through Microsoft's MarkItDown executable

Configure LlamaParse or PaddleOCR with:

```env
BLIP_LLAMA_CLOUD_API_KEY=...
BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN=...
```

Install MarkItDown separately, with the extras needed for your file types. The
full official package is the simplest option:

```bash
uv tool install 'markitdown[all]'
```

MarkItDown usage follows
Microsoft's [official project documentation](https://github.com/microsoft/markitdown).

Provider selection follows the normal Blip rule: explicit request, configured
default, then sole available provider. MarkItDown is available when its
executable is on `PATH`; LlamaParse and PaddleOCR are available when their
credentials are configured. Set `BLIP_PARSER_PROVIDER` when more than one is
available. Provider failure never falls back to another provider.

Parse a local file to Markdown, the default CLI representation:

```bash
bun run blip parse report.pdf --provider llamaparse
bun run blip parse scan.pdf --provider paddleocr
bun run blip parse deck.pptx --provider markitdown --out deck.md
```

Choose text or normalized structured JSON:

```bash
bun run blip parse report.pdf --format text
bun run blip parse report.pdf --format json --out report.json
```

JSON is normalized rather than raw provider output. LlamaParse preserves its
rich page and item structure. PaddleOCR preserves normalized Markdown and text
per page with sequential 1-based `pageNumber` entries (`1..N`, reflecting
processed output order rather than source PDF page numbers when `--pages` is
used). MarkItDown honestly returns document-level
Markdown with `pages: []` because its CLI does not expose page boundaries. Its
text projection is the same textual Markdown content.

Save embedded raster images beside Markdown or JSON output with `--images`. Blip requests embedded images only, downloads them before their provider URLs expire, validates their metadata and content, and rewrites matching Markdown and HTML `<img>` image references relative to the output file:

```bash
bun run blip parse report.pdf \
  --out report.md \
  --images report-images

bun run blip parse report.pdf \
  --format json \
  --out report.json \
  --images report-images
```

JSON contains image metadata and local output paths, not encoded image bytes.
`--images` requires `--out` and Markdown or JSON output. LlamaParse additionally
requires a non-fast tier. MarkItDown does not expose embedded-image extraction.
Existing image directories are preserved unless `--force` is supplied.

Limit parsing to selected 1-based pages:

```bash
bun run blip parse report.pdf --pages 1,3,5-8
```

Page selection is supported by LlamaParse and PaddleOCR. On PaddleOCR, single-file requests without `--pages` can truncate at 100 pages per Baidu defaults, while async `--pages` chunked selections allow up to 1000 parsed pages per job. MarkItDown does not expose page
selection and rejects `--pages` explicitly.

LlamaParse tiers are exposed directly. Blip defaults to `agentic` because the default Markdown output requires a non-fast tier. `fast` remains available for text and JSON output without embedded image extraction, while `cost_effective` offers a cheaper AI-powered parse and `agentic_plus` opts into progressively richer AI-powered processing. Versions default to `latest` and may be pinned explicitly. Custom prompts require a non-fast tier:

```bash
bun run blip parse contract.pdf \
  --provider llamaparse \
  --tier agentic \
  --prompt "Preserve legal clause numbering exactly"

bun run blip parse report.pdf \
  --provider llamaparse \
  --tier agentic \
  --version latest \
  --pages 1-10
```

`--tier`, `--version`, and `--prompt` are LlamaParse controls and require
`--provider llamaparse`.

PaddleOCR exposes `PaddleOCR-VL-1.6` document layout flags for PDF and image files (up to 50 MiB); all three default to `false`:

```bash
bun run blip parse scan.pdf \
  --provider paddleocr \
  --orientation-classify \
  --unwarp \
  --chart-recognition \
  --out scan.md \
  --images scan-images
```

`--orientation-classify`, `--unwarp`, and `--chart-recognition` require
`--provider paddleocr`.

Automatic provider selection accepts only common parse options. A selected
provider still rejects common controls that it cannot honor.

Output files must match the selected representation: `.md` for Markdown, `.txt` for text, or `.json` for JSON. Existing files are preserved unless `--force` is supplied with `--out`.

The same normalized capability is available through TypeScript:

```ts
const parsed = await blip.parser.parse({
  inputPath: "report.pdf",
  provider: "llamaparse",
  tier: "agentic",
  pages: "1-5",
  extractImages: true,
});

console.log(parsed.markdown);
console.log(parsed.pages[0]?.items);
console.log(parsed.images?.[0]?.image); // Blob
```

Parsing accepts one explicit local file only. It does not accept URLs,
directories, globs, or batches. LlamaParse uploads with the `parse` purpose;
PaddleOCR submits asynchronous `PaddleOCR-VL-1.6` jobs to Baidu AI Studio;
MarkItDown runs a structured local process without enabling plugins. The
library returns requested embedded images as validated `Blob` assets, while the
CLI owns local image writes and Markdown path rewriting. Screenshots, layout
crops, word-level grounding files, forms enrichment, and table XLSX artifacts
are not exposed.

Common results contain the input path, normalized pages, Markdown and text
projections, optional embedded images, and duration. Provider-discriminated
results retain provider metadata; LlamaParse results include the job ID, tier,
and version; PaddleOCR results include the job ID and model; MarkItDown adds no metadata it cannot produce.

## Search

Configure Serper with `BLIP_SERPER_API_KEY`, Tavily with `BLIP_TAVILY_API_KEY`, or Exa with `BLIP_EXA_API_KEY`. When several are configured, set `BLIP_SEARCH_PROVIDER` or select a provider explicitly. Successful normalized search results are cached in Blip's SQLite database for five minutes by default; configure the TTL with `BLIP_SEARCH_CACHE_TTL_MS`.

Search with the configured or sole available provider:

```bash
bun run blip search "latest Bun release"
```

Select a provider and result limit, or force a fresh provider request:

```bash
bun run blip search "latest Bun release" \
  --provider tavily \
  --limit 10

bun run blip search "latest Bun release" --provider tavily --fresh
```

Exa supports normal low-latency search modes, specialized categories, and a two-letter country location bias:

```bash
bun run blip search "recent vector database benchmarks" \
  --provider exa \
  --type fast \
  --category research-paper \
  --country id
```

Exa types are `instant`, `fast`, and `auto`, with `auto` as the provider default. Categories are `company`, `people`, `research-paper`, `news`, `personal-site`, and `financial-report`. `--country` biases ranking toward a location; it is not a strict result-country filter. These three options require `--provider exa`.

Print the normalized result as JSON for shell pipelines:

```bash
bun run blip search "latest Bun release" --provider tavily --json
```

Write the same normalized result to a JSON file:

```bash
bun run blip search "latest Bun release" \
  --out storage/search/bun.json
```

`--json` selects the JSON representation for stdout, and may be combined with `--out` to write JSON to a file instead. Existing files are preserved unless `--force` is supplied with `--out`. `--fresh` bypasses the cache read, performs a provider request, and stores the successful result back in the cache.

The providers intentionally return different source material. Serper wraps Google organic results, so `snippet` is usually a short search-result excerpt and may include provider date text. Tavily returns query-focused extracted content plus a relevance `score`, so its snippets are often much longer. Exa returns query-relevant page highlights and an estimated publication date when available. Blip normalizes all three to the same title, URL, snippet, and position fields while preserving provider-specific optional fields.

The same capability is available through TypeScript:

```ts
const result = await blip.search.search({
  query: "latest Bun release",
  provider: "serper",
  maxResults: 10,
  fresh: true,
});

const direct = await blip.search.tavily.search({
  query: "latest Bun release",
  maxResults: 5,
});

const semantic = await blip.search.exa.search({
  query: "recent vector database benchmarks",
  searchType: "fast",
  category: "research-paper",
  country: "id",
  maxResults: 5,
});
```

The initial search capability uses Serper's and Tavily's basic web-search endpoints plus Exa's direct Search API with highlights. Results normalize titles, HTTP or HTTPS URLs, snippets, positions, optional Tavily relevance scores, and provider date text. Cache identity includes the selected provider, normalized query, result limit, and Exa-specific search controls when present; terminal formatting, JSON output, output paths, and overwrite controls do not affect the cache key. Successful empty result sets are cached, while provider errors are not. Exa full page text and subpage crawling remain outside search; use the fetch capability below. Summaries, answer output, deep search modes, and domain and date filters remain outside this operation. Blip does not merge providers, retry through another provider, or silently fall back.

## Web fetch, crawl, and map

Blip supports direct Exa and Tavily providers. Exa reuses `BLIP_EXA_API_KEY` and Tavily reuses `BLIP_TAVILY_API_KEY`; their existing timeout variables are shared with search. When both keys are configured, set `BLIP_FETCH_PROVIDER` to `exa` or `tavily`, or select one explicitly. Successful fetch, crawl, and map results are cached in Blip's SQLite database for one hour by default. Configure the TTL with `BLIP_FETCH_CACHE_TTL_MS`. Blip does not route these operations through 9Router.

Fetch one page as clean Markdown:

```bash
bun run blip fetch https://example.com/article --provider tavily
```

Print the normalized result as JSON or limit the returned page content after retrieval:

```bash
bun run blip fetch https://example.com/article --provider exa --json
bun run blip fetch https://example.com/article --provider tavily --max-characters 10000
```

Tavily fetch uses advanced Markdown extraction by default so tables, embedded content, and JavaScript-rendered pages get the higher-success extraction path. When Exa is called, it requests full text from a fresh live crawl by default. Blip exposes neither provider's extraction-depth or verbosity controls yet.

Cache entries store the full normalized provider result before `--max-characters` is applied. This means a cached full page can satisfy later requests with different character limits without another provider call. Output format, output path, overwrite behavior, and `--max-characters` do not create separate cache entries. Use `--fresh` to bypass a cached result, call the selected provider, and replace the cache entry:

```bash
bun run blip fetch https://example.com/article --provider tavily --fresh
```

Write Markdown or JSON to an exact path:

```bash
bun run blip fetch https://example.com/article \
  --provider tavily \
  --out storage/fetch/article.md

bun run blip fetch https://example.com/article \
  --provider tavily \
  --json \
  --out storage/fetch/article.json
```

Markdown output requires a `.md` or `.markdown` path. JSON output requires `--json` and a `.json` path. Existing files are preserved unless `--force` is supplied with `--out`. `--json` may be combined with `--out`; it selects the representation rather than only the destination.

Crawl one root page plus up to 10 discovered linked subpages by default:

```bash
bun run blip crawl https://docs.example.com --provider tavily
```

Change the maximum discovered-page count or ask Exa to prioritize relevant subpages:

```bash
bun run blip crawl https://docs.example.com \
  --provider exa \
  --limit 20 \
  --target api,reference,guides
```

`--limit` accepts 1 through 100 and counts discovered subpages, not the root page. `--target` is Exa-only because Tavily's natural-language crawl instructions do not have the same semantics. Tavily crawl stays at one link depth, excludes external domains, and uses advanced Markdown extraction. `--max-characters` applies independently to the root and each discovered page after retrieval.

Markdown crawl output combines the root and discovered pages into one document with source URLs. JSON preserves the root separately from the `pages` array.

Map discovers URLs without fetching their page content. Tavily is currently the only map provider, so it is selected automatically:

```bash
bun run blip map https://docs.example.com
bun run blip map https://docs.example.com --limit 25 --json
```

Map defaults to 10 discovered URLs, stays at one link depth, excludes external domains, and keeps the root URL separate from the returned `urls` list. Plain output prints one URL per line; JSON returns `provider`, `rootUrl`, and `urls`. Markdown and JSON file output use the same `--out` and `--force` safety rules as fetch and crawl. `--fresh` is available on fetch, crawl, and map.

The same operations are available through TypeScript:

```ts
const page = await blip.fetch.fetch({
  url: "https://example.com/article",
  provider: "tavily",
  maxCharacters: 10000,
  fresh: false,
});

const docs = await blip.fetch.crawl({
  url: "https://docs.example.com",
  provider: "tavily",
  limit: 10,
});

const urls = await blip.fetch.map({
  url: "https://docs.example.com",
  limit: 10,
});
```

Fetch accepts one URL per operation. Crawl accepts one root URL and returns normalized Markdown for that root plus discovered subpages. Map returns discovered URLs only. Cache keys include the selected provider, normalized URL, and retrieval inputs that affect provider output, such as crawl limit and targets or map limit. Only successful normalized results are written to cache; provider errors are not cached. Exa `statuses` failures and Tavily failed or malformed results are checked without exposing provider response bodies. Provider failures never trigger fallback.

## Translate

Translate up to 5000 characters through Google Translate's undocumented web endpoint. The source language defaults to automatic detection:

```bash
bun run blip translate "Hello world" --to id
bun run blip translate "Selamat pagi" --from id --to en
```

Print the normalized result as JSON:

```bash
bun run blip translate "Hello world" --to id --json
```

The same capability is available through TypeScript:

```ts
const translation = await blip.translation.translate({
  text: "Hello world",
  targetLanguage: "id",
});
```

Results include the original text, translated text, detected or selected source language, target language, and `google-web` provider identity. Language codes receive syntax validation without a hardcoded catalog. Blip performs one request without batching, chunking, retry, fallback, or caching.

This endpoint requires no API key but is not an official supported Google Cloud Translation API. Availability, limits, and response compatibility may change without notice. Configure only the request timeout with `BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS`.

## News

Configure one or more news providers with `BLIP_GNEWS_API_KEY`, `BLIP_CURRENTS_API_KEY`, or `BLIP_NEWSDATA_API_KEY`. When several are configured, set `BLIP_NEWS_PROVIDER` to `gnews`, `currents`, or `newsdata`, or select one explicitly. Provider failures do not trigger fallback. Successful normalized search and headline results are cached in Blip's SQLite database for five minutes by default; configure the TTL with `BLIP_NEWS_CACHE_TTL_MS`.

Set `BLIP_NEWS_LANGUAGE` and `BLIP_NEWS_COUNTRY` to optional two-letter defaults shared by news search and headlines. Explicit `--language` and `--country` values override them. When neither configuration nor a command supplies a value, Blip omits that filter and lets the selected provider decide. Use `--fresh` on either operation to bypass a cached result, call the selected provider, and replace the cache entry.

Search news articles by keyword:

```bash
bun run blip news search "AI regulation" --provider currents
bun run blip news search "AI regulation" --provider newsdata
bun run blip news search "AI regulation" --provider gnews --fresh
```

Filter GNews or Currents search results by publication time. Date-only values use UTC day boundaries: `--from` starts at `00:00:00.000Z`, while `--to` ends at `23:59:59.999Z`.

```bash
bun run blip news search "AI regulation" \
  --provider gnews \
  --from 2026-08-01 \
  --to 2026-08-03
```

GNews can also restrict keyword matching to `title`, `description`, or `content`:

```bash
bun run blip news search "AI regulation" \
  --provider gnews \
  --in title,description
```

Date ranges apply only to search. NewsData's implemented latest endpoint does not support arbitrary ranges, and search-field selection is GNews-only; unsupported combinations fail before a provider request.

GNews alone supports the shared `--sort` option:

```bash
bun run blip news search "AI regulation" \
  --provider gnews \
  --limit 10 \
  --language en \
  --country us \
  --sort relevance
```

Get ranked top headlines. Available Blip categories are `general`, `world`, `nation`, `business`, `technology`, `entertainment`, `sports`, `science`, and `health`:

```bash
bun run blip news headlines \
  --provider newsdata \
  --category technology \
  --country id \
  --language id
```

NewsData supports every shared category and optional headline queries. Currents does not support headline queries, and its V2 taxonomy has no honest mapping for `world` or `nation`; those combinations are rejected. Currents maps both `science` and `technology` to its combined `science_technology` category.

```bash
bun run blip news headlines \
  --provider newsdata \
  --category business \
  --query "interest rates"
```

Write either normalized operation result as JSON:

```bash
bun run blip news search "AI regulation" \
  --provider currents \
  --out storage/news/ai-regulation.json

bun run blip news headlines \
  --provider newsdata \
  --category technology \
  --out storage/news/technology.json
```

Print either normalized operation result as JSON for shell pipelines:

```bash
bun run blip news search "AI regulation" --provider currents --json
```

`--json` selects the JSON representation for stdout, and may be combined with `--out` to write JSON to a file instead. Existing files are preserved unless `--force` is supplied with `--out`.

The same capability is available through TypeScript:

```ts
const articles = await blip.news.search({
  query: "AI regulation",
  provider: "currents",
  maxResults: 10,
  language: "en",
  country: "us",
  from: "2026-08-01",
  to: "2026-08-03",
});

const headlines = await blip.news.headlines({
  provider: "newsdata",
  category: "technology",
  country: "id",
  language: "id",
});

const sorted = await blip.news.gnews.search({
  query: "AI regulation",
  sortBy: "relevance",
});

const latest = await blip.news.currents.headlines({
  category: "business",
  maxResults: 5,
});

const regional = await blip.news.newsdata.headlines({
  category: "nation",
  maxResults: 5,
});
```

GNews uses dedicated search and top-headline endpoints. Currents uses its V2 search and latest-news endpoints with bearer authentication. NewsData uses its latest endpoint for both keyword search and headline feeds, so NewsData search covers its current latest-news window rather than its separate archive product.

News results normalize article and source identifiers, titles, HTTP or HTTPS URLs, descriptions, image URLs, publication timestamps, languages, authors, categories, source metadata, positions, and optional provider totals. Currents does not return a documented publisher object, so Blip derives source identity from the article URL. Provider content blobs remain excluded. `NewsService` removes exact repeated URLs and repeated publisher copies with the same normalized title, source identity, and publication timestamp. The first-ranked copy is preserved and positions are compacted. Provider totals remain provider-reported and may therefore be larger than the locally returned article count. Deduplication can leave fewer articles than requested because Blip does not make another request to refill removed results. Each operation makes one provider request without pagination, merging, retry, or fallback.

## Speech to text

Configure direct Groq transcription with `BLIP_GROQ_API_KEY`, or configure 9Router with `BLIP_9ROUTER_BASE_URL`, `BLIP_9ROUTER_API_KEY`, and an optional `BLIP_9ROUTER_STT_MODEL`. `BLIP_STT_PROVIDER` accepts `groq` or `9router`. Groq uses its fixed Whisper model list. 9Router accepts configured `groq/<model>` and `dg/<model>` route IDs such as `groq/whisper-large-v3` or `dg/nova-3`.

Transcribe audio with the configured or sole available provider:

```bash
bun run blip transcribe recording.mp3
```

Video and audio formats outside the direct speech-to-text input set are
converted to temporary WAV audio with FFmpeg. The first audio stream is used,
and the temporary file is removed after success or failure:

```bash
bun run blip transcribe interview.mp4
```

Optionally trim leading and trailing silence before transcription. Internal
pauses remain intact. Blip detects silence below -50 dB for at least 0.1 seconds
and keeps 0.05 seconds of padding at each trimmed edge:

```bash
bun run blip transcribe interview.mp4 --trim-silence
```

`--trim-silence` may be combined with `--timestamps`. Those timestamps are
relative to the processed audio timeline, not the original media timeline.
Video timestamps without silence trimming are relative to the extracted audio
timeline.

Write text or JSON directly with `--out`. Existing files are preserved unless
`--force` is supplied:

```bash
bun run blip transcribe interview.mp4 \
  --trim-silence \
  --timestamps segment \
  --format json \
  --out transcript.json
```

Select direct Groq and provide a language hint:

```bash
bun run blip transcribe recording.wav \
  --provider groq \
  --model whisper-large-v3 \
  --language id
```

Select 9Router explicitly. A model may come from `BLIP_9ROUTER_STT_MODEL` or `--model`:

```bash
bun run blip transcribe recording.wav \
  --provider 9router \
  --model groq/whisper-large-v3 \
  --timestamps segment \
  --format json
```

Direct Groq supports requested `segment` and `word` timestamps. 9Router `groq/*` routes use JSON for plain transcripts and `verbose_json` for requested segments; word timestamps are rejected before network access. 9Router `dg/*` routes send only the audio file, model, and optional language and currently reject all timestamp requests. Timestamp output requires JSON. `--model` always requires an explicit provider.

Known 9Router examples are `groq/whisper-large-v3`, `groq/whisper-large-v3-turbo`, `groq/distil-whisper-large-v3-en`, `dg/nova-3`, `dg/nova-2`, `dg/whisper-large`, and `dg/nova`. These are help examples rather than a complete allowlist; the connected 9Router instance decides which model suffixes are configured.

The same capability accepts a provider-neutral Blob through TypeScript:

```ts
const result = await blip.speechToText.transcribe({
  audio: {
    content: Bun.file("recording.wav"),
    fileName: "recording.wav",
  },
  provider: "9router",
  model: "groq/whisper-large-v3",
  language: "id",
  timestamps: ["segment"],
});

const videoResult = await blip.workflows.transcribe.run({
  inputPath: "interview.mp4",
  trimSilence: true,
  provider: "groq",
});
```

The speech-to-text service accepts audio Blobs only. Initial direct extensions
are `.flac`, `.mp3`, `.mpga`, `.m4a`, `.ogg`, and `.wav`. The transcription
workflow adds local path validation, video audio extraction, format conversion,
optional edge-silence trimming, and temporary-file cleanup. URLs, downloading,
translation, streaming, diarization, retries, Blip-level fallback, caching, and
transcript persistence remain outside this operation. Blip makes one request to
the selected provider. 9Router route modules only adapt request and response
differences; 9Router remains responsible for its own connection selection and
internal account routing.

Results normalize the selected provider and requested model, full transcript text, optional detected language, supported requested timestamps in integer milliseconds, optional audio duration, and processing duration. Unrequested timestamp arrays are omitted even when a provider returns them. Unsupported or missing requested data fails instead of silently returning a weaker result.

## Text to speech

Configure direct Deepgram synthesis with `BLIP_DEEPGRAM_API_KEY`, or configure 9Router with the shared `BLIP_9ROUTER_BASE_URL` and `BLIP_9ROUTER_API_KEY`. Set `BLIP_TTS_PROVIDER` when both are usable. Deepgram defaults to `aura-2-thalia-en`; 9Router requires an explicit model or `BLIP_9ROUTER_TTS_MODEL`. CLI output defaults to the current working directory or `BLIP_TTS_OUTPUT_DIR`.

Synthesize and save with the configured defaults:

```bash
bun run blip speak "Hello from Blip"
```

Choose an explicit Aura voice, speed, format, and path:

```bash
bun run blip speak "Welcome back" \
  --provider deepgram \
  --model aura-2-thalia-en \
  --speed 0.9 \
  --format wav \
  --out welcome.wav
```

Deepgram Flux batch voices use the `/v2/speak` route and do not accept the Aura speed option:

```bash
bun run blip speak "Your appointment is confirmed" \
  --provider deepgram \
  --model flux-haley-en \
  --out appointment.mp3
```

9Router TTS uses `/v1/audio/speech` and supports three verified route shapes. Edge encodes locale and voice in the model, Google uses its language code as the model suffix, and Inworld requires both model and voice:

```bash
bun run blip speak "Halo dunia" \
  --provider 9router \
  --model edge-tts/id-ID-GadisNeural

bun run blip speak "Selamat datang" \
  --provider 9router \
  --model google-tts/id

bun run blip speak "Welcome" \
  --provider 9router \
  --model inworld/inworld-tts-1.5-mini/Shaun
```

List current models without synthesis text. Provider summaries avoid dumping hundreds of entries; `--route` shows full rows, `--language` accepts a language name, code, or locale, and `--json` returns the same structured catalog for shell automation. Successful provider catalogs are cached for one hour by default through `BLIP_TTS_MODEL_CACHE_TTL_MS`; language filtering happens after cache lookup, so several language views reuse the same provider catalog. `--fresh` bypasses the catalog cache. Synthesis audio is not cached.

```bash
bun run blip speak --list-models --provider deepgram
bun run blip speak --list-models --provider deepgram --route aura --language es
bun run blip speak --list-models --provider deepgram --route aura --fresh
bun run blip speak --list-models --provider deepgram --route flux
bun run blip speak --list-models --provider 9router --route edge-tts --language id
bun run blip speak --list-models --provider 9router --route google-tts --json
bun run blip speak --list-models --provider 9router --route inworld
```

Deepgram Aura entries come from its authenticated model endpoint. Flux uses the current built-in launch catalog because Deepgram's model endpoint does not include Flux. 9Router Edge entries come from the same dynamic Bing voice catalog used by 9Router, while Google uses 9Router's built-in 60-language list. Inworld always shows its two verified model IDs and adds dynamic voices when the connected 9Router voice endpoint succeeds; otherwise the command prints a warning and keeps the model list. Catalog results containing warnings are not cached, so transient dynamic-discovery failures are retried on the next listing.

All supported 9Router synthesis routes return MP3 and reject `--speed`. Google TTS accepts at most 200 characters per request; Edge TTS and Inworld accept at most 2000 in Blip. NVIDIA NIM, OpenRouter, Local Device, and ElevenLabs routes are intentionally unsupported because they were not reliable in the tested 9Router setup.

Use `--play` to pass the returned audio Blob through the speak-and-play workflow. Without `--out`, playback uses a temporary file and removes it afterward. With both flags, Blip synthesizes once, saves the audio, and plays the same Blob:

```bash
bun run blip speak "Play without saving" --play
bun run blip speak "Save and play" --out speech.mp3 --play
```

The library service returns audio as a Blob and writes only when `outputPath` is supplied:

```ts
const models = await blip.textToSpeech.listModels({
  provider: "9router",
  route: "edge-tts",
  language: "id",
});

const speech = await blip.textToSpeech.synthesize({
  text: "Hello from the library",
  provider: "deepgram",
  model: "aura-2-thalia-en",
  format: "mp3",
});

await Bun.write("speech.mp3", speech.audio);

const saved = await blip.textToSpeech.synthesize({
  text: "Save through the service",
  outputPath: "storage/tts/saved.wav",
  format: "wav",
});

await blip.workflows.speakAndPlay.run({
  text: "Play this Blob",
  provider: "deepgram",
  model: "flux-haley-en",
});

await blip.audioPlayer.play({
  audio: Bun.file("speech.mp3"),
  fileName: "speech.mp3",
});
```

Audio playback has no standalone CLI command. Use `speak --play` for
synthesized speech or `blip.audioPlayer.play()` for an existing audio Blob.

Direct Deepgram supports MP3, WAV, Ogg Opus, FLAC, and AAC and limits each synthesis request to 2000 characters. Aura models use `/v1/speak`; Flux batch models use the Early Access `/v2/speak` route. Model discovery returns structured provider, route, model, voice, language, source, and warning fields for reuse by future HTTP and MCP interfaces. Deepgram and Edge voice IDs are syntax-validated without complete hard allowlists. Google language codes and Inworld model IDs use the verified 9Router v0.5.50 catalog. Streaming WebSockets, callbacks, pronunciation controls, text chunking, and automatic audio conversion remain outside this operation.

## Weather

Blip supports Open-Meteo and WeatherAPI.com for current conditions, upcoming hourly forecasts, and daily forecasts. Open-Meteo is the deterministic default and works without a credential through its non-commercial open-access endpoint. Select WeatherAPI explicitly or set `BLIP_WEATHER_PROVIDER=weatherapi` after configuring `BLIP_WEATHERAPI_API_KEY`. Successful normalized results are cached in Blip's SQLite database for 15 minutes by default; configure the TTL with `BLIP_WEATHER_CACHE_TTL_MS`.

Set `BLIP_WEATHER_LOCATION` to a default place query such as `Makassar, Indonesia`. Commands and library calls may then omit the target. An explicit place or coordinate target always overrides the configured location.

```bash
bun run blip weather current
bun run blip weather current "Makassar, Indonesia"
bun run blip weather current "Makassar, Indonesia" --fresh

bun run blip weather hourly "Makassar, Indonesia" \
  --hours 12

bun run blip weather forecast "Makassar, Indonesia" \
  --provider weatherapi \
  --days 7
```

Coordinates are supported instead of a place query:

```bash
bun run blip weather hourly \
  --latitude -5.14861 \
  --longitude 119.43194 \
  --hours 24
```

Use `--units metric|imperial` to choose the normalized unit system. Hourly requests support 1–168 upcoming hours and default to 24. Daily forecasts support 1–14 days and default to 3. `--fresh` bypasses a cached result, calls the selected provider, and replaces the stored result. Print any operation result as JSON with `--json`; `--json` may be combined with `--out` to write JSON to a file instead. Any operation can write normalized JSON with `--out`; existing files are preserved unless `--force` is supplied.

```ts
const current = await blip.weather.current({
  target: { type: "place", query: "Makassar, Indonesia" },
});

const configuredLocation = await blip.weather.current({});

const hourly = await blip.weather.hourly({
  target: {
    type: "coordinates",
    latitude: -5.14861,
    longitude: 119.43194,
  },
  hours: 24,
});

const forecast = await blip.weather.forecast({
  target: { type: "place", query: "Makassar, Indonesia" },
  provider: "weatherapi",
  days: 7,
});
```

Open-Meteo place queries perform a geocoding request followed by a weather request; coordinate targets skip geocoding. Its open-access service is for non-commercial use and normalized results retain Open-Meteo and GeoNames attribution. Supplying `BLIP_OPEN_METEO_API_KEY` switches to Open-Meteo customer endpoints. WeatherAPI uses its location-aware current and forecast endpoints and requires a key.

Results normalize the resolved location, timezone, units, condition category and provider code, current values, hourly values, daily summaries, source attribution, and a safety disclaimer. Provider failures do not populate the cache or trigger fallback or cross-provider merging.

## QR

Render content as a QR code in the terminal:

```bash
bun run blip qr "https://example.com"
```

Write a PNG instead:

```bash
bun run blip qr "https://example.com" --out storage/qr/example.png
```

Existing files are preserved by default. Use `--force` with `--out` to replace one explicitly:

```bash
bun run blip qr "https://example.com" \
  --out storage/qr/example.png \
  --force
```

The same capability is available through TypeScript:

```ts
const terminal = await blip.qr.generate({
  content: "https://example.com",
});

const file = await blip.qr.generate({
  content: "https://example.com",
  outputPath: "storage/qr/example.png",
});
```

QR generation has no provider selection or environment configuration. Terminal output is the default; file output currently supports PNG only.

## Notify

Configure Discord with `BLIP_DISCORD_WEBHOOK_URL`. Configure Telegram with `BLIP_TELEGRAM_BOT_TOKEN` and `BLIP_TELEGRAM_CHAT_ID`.

Without `--provider`, Blip sends to every fully configured provider:

```bash
bun run blip notify "Download complete"
```

Select one provider or several comma-separated providers:

```bash
bun run blip notify "Download complete" --provider telegram
bun run blip notify "Download complete" --provider discord,telegram
```

`--provider auto` is equivalent to omitting the option. Automatic and multi-provider sends accept only the common message. Provider-specific options require exactly one explicit provider:

```bash
bun run blip notify "Download complete" \
  --provider discord \
  --username Blip \
  --avatar-url https://example.com/avatar.png

bun run blip notify "Download complete" \
  --provider telegram \
  --chat-id 123456789
```

Use the service or direct provider APIs from TypeScript:

```ts
const blip = createBlip();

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

Webhook URLs and bot credentials are read by root configuration, never accepted as CLI arguments, and never included in provider errors. Both providers use the shared HTTP timeout helper and native `fetch`.

## Download

Automatic provider selection routes recognized Instagram post URLs to Instaloader, recognized TikTok post and short-link URLs to TikWM, recognized Xiaohongshu posts, Threads posts, and Spotify track URLs to BTCH, recognized YouTube video URLs to yt-dlp, and other URLs to aria2c:

```bash
bun run blip download https://example.com/file.zip
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID"
bun run blip download "https://www.instagram.com/p/SHORTCODE/"
bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID"
bun run blip download "https://www.tiktok.com/@USERNAME/photo/PHOTO_ID"
bun run blip download "https://www.threads.com/@USERNAME/post/POST_ID"
bun run blip download "https://www.threads.com/t/POST_ID"
bun run blip download "https://www.xiaohongshu.com/explore/NOTE_ID"
bun run blip download "https://open.spotify.com/track/TRACK_ID"
```

TikWM accepts public TikTok video, photo, story, and short-link HTTP or HTTPS URLs. yt-dlp accepts HTTP and HTTPS URLs. aria2c accepts HTTP, HTTPS, FTP, and SFTP URLs. Invalid URLs are rejected before starting provider work.

Choose a provider explicitly:

```bash
bun run blip download https://example.com/file.zip --provider aria2c
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" --provider yt-dlp
bun run blip download "https://www.instagram.com/p/SHORTCODE/" --provider instaloader
bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID" --provider tikwm
bun run blip download "https://www.threads.com/@USERNAME/post/POST_ID" --provider btch
```

Choose a shared destination directory:

```bash
bun run blip download https://example.com/file.zip --dir storage/downloads
```

Select one-based media items from Instagram, Threads, or TikTok photo posts without choosing a provider explicitly:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" --items 1-3
bun run blip download "https://www.threads.com/@USERNAME/post/POST_ID" --items 1,3-5
bun run blip download "https://www.tiktok.com/@USERNAME/photo/PHOTO_ID" --items 1,3-5
bun run blip download "https://www.instagram.com/p/SHORTCODE/" --exclude-items 4
bun run blip download "https://www.threads.com/@USERNAME/post/POST_ID" --items 1-15 --exclude-items 3-5
```

`--items` and `--exclude-items` accept comma-separated item numbers and inclusive ranges. Exclusions are applied after inclusions; without `--items`, exclusions start from every available item. Duplicate and overlapping selections are collapsed, and media keeps its original post order. Invalid, descending, out-of-range, or empty resulting selections fail instead of silently selecting different media. Item selection affects downloaded media only; retained metadata still describes the complete post. TikTok video posts reject item selection after TikWM identifies the post media; the story marker does not change video or carousel behavior. Other download providers reject both options before starting a download.

aria2c accepts a literal output filename:

```bash
bun run blip download https://example.com/file.zip \
  --provider aria2c \
  --out archive.zip
```

yt-dlp downloads at up to 1080p by default. Use `--resolution` with an explicit yt-dlp provider to override the maximum:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --resolution 720
```

yt-dlp accepts a filename template. Path separators are rejected; use `--dir` for the destination directory:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --template "%(title)s [%(id)s].%(ext)s"
```

Provider-specific options require an explicit provider. `--items` and `--exclude-items` are provider-neutral and work with automatic Instagram, Threads, and TikTok routing. Automatic routing never retries with another provider after a failure.

### Instagram

Instaloader supports one Instagram post, reel, or legacy TV URL per command:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" \
  --provider instaloader
```

Image posts produce an image file, video posts produce a video file, and carousel posts may produce several image and video files. Profile, hashtag, story, highlight, feed, and saved-post collection targets are not supported.

### TikWM

TikWM is a narrow, credential-free remote provider for public TikTok video, photo, story, and short-link URLs. Blip sends the target URL to the unofficial third-party TikWM service, validates normalized metadata and returned remote URLs, then downloads media immediately. No TikWM package or local executable is installed.

```bash
bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID"
bun run blip download "https://www.tiktok.com/@USERNAME/photo/PHOTO_ID" --items 1,3
```

Video and story posts download HD without a watermark by default, falling back to the standard no-watermark variant only when TikWM omits HD. Select another exposed variant explicitly:

```bash
bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID" \
  --provider tikwm \
  --quality standard

bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID" \
  --provider tikwm \
  --quality watermarked
```

Photo posts download every URL in TikWM's `images` array by default. Non-empty `images` determines carousel media before video fields are considered because TikWM may place the photo post's soundtrack in its `play` fields. `is_story` is retained as metadata; stories are detected automatically and do not use a CLI flag.

TikWM exposes source music separately from audio mixed into a post video. Add the full source soundtrack to normal media, or download only that soundtrack:

```bash
bun run blip download "https://www.tiktok.com/@USERNAME/photo/PHOTO_ID" \
  --provider tikwm \
  --music

bun run blip download "https://www.tiktok.com/@USERNAME/video/VIDEO_ID" \
  --provider tikwm \
  --music-only
```

`--with-metadata` writes normalized post, author, media, music, engagement, region, timestamp, and story data beside downloads. `--metadata-only` prints it or saves it under `--dir`; TikWM does not expose `--meta` field filtering. Returned CDN URLs are signed and temporary. Blip detects output extensions from response MIME types, preserves existing files with numeric suffixes, makes one TikWM API request per operation, does not retry rate limits, and never falls back to another provider. Third-party reports disagree on the daily free limit but consistently describe an approximately one-request-per-second limit; treat both limits and source-quality availability as service-controlled behavior.

### BTCH

BTCH is a narrow remote provider for public Xiaohongshu posts, Threads posts, and Spotify track URLs. Blip sends the target URL to the third-party BTCH backend, validates its response, then downloads the returned media URL directly. No BTCH npm dependency is installed.

```bash
bun run blip download "https://www.xiaohongshu.com/explore/NOTE_ID" --provider btch
bun run blip download "https://www.threads.com/@USERNAME/post/POST_ID" --provider btch
bun run blip download "https://www.threads.com/t/POST_ID" --provider btch
bun run blip download "https://open.spotify.com/track/TRACK_ID" --provider btch
```

Xiaohongshu metadata can include the note ID, author, title, description, engagement, image URLs, and downloadable media variants. Threads accepts full post URLs and `/t/POST_ID` share links. Blip enriches BTCH's single-media Threads response from the public Threads embed so carousel posts download every exposed image or video; Threads metadata remains media-level only. Spotify track results include title, artwork, duration, and downloadable audio formats; the returned audio is provided through BTCH's third-party delivery chain and is not represented as original Spotify CDN media.

Use `--with-metadata` to keep normalized metadata beside downloaded media, or `--metadata-only` to return it without downloading media:

```bash
bun run blip download "https://open.spotify.com/track/TRACK_ID" \
  --provider btch \
  --metadata-only
```

BTCH metadata is platform-specific, so `--meta` field filtering is not exposed. Album, playlist, profile, and other collection operations are intentionally unsupported. BTCH failures never fall back to another provider.

## Metadata

Download media and write yt-dlp's cleaned `.info.json` alongside it:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --with-metadata
```

Extract structured metadata without downloading media:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --metadata-only
```

Without `--dir`, Blip prints the normalized JSON. Supply `--dir` to save it as `<media-id>.json` instead:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --metadata-only \
  --dir ~/Downloads
```

Select the fields returned by Blip:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --metadata-only \
  --meta title,uploader,viewCount,formats
```

yt-dlp field names:

```text
id, title, description, uploader, channel, durationSeconds,
viewCount, likeCount, commentCount, thumbnail, webpageUrl,
uploadDate, timestamp, availability, isLive, tags, categories,
formats, comments
```

Instaloader metadata uses provider-specific fields:

Download an Instagram post and keep Instaloader's metadata JSON beside the media:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" \
  --provider instaloader \
  --with-metadata \
  --meta shortcode,caption,ownerUsername
```

Extract it without downloading media:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" \
  --provider instaloader \
  --metadata-only \
  --meta shortcode,caption,ownerUsername,mediaCount,media
```

Add `--dir` to save the normalized result as `<shortcode>.json` instead of printing it:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" \
  --provider instaloader \
  --metadata-only \
  --dir ~/Downloads \
  --meta shortcode,caption,ownerUsername,mediaCount,media
```

```text
shortcode, mediaId, caption, title, ownerUsername, ownerId,
takenAt, likeCount, commentCount, type, isVideo, mediaCount,
thumbnail, videoUrl, videoViewCount, videoDuration, hashtags,
mentions, taggedUsers, location, media
```

Without `--meta`, Blip returns each provider's predefined basic fields and excludes large collections such as yt-dlp `formats` and `comments` or Instaloader `media`. Missing provider fields are omitted.

`--meta` filters the structured metadata printed or saved by `--metadata-only`. Provider files written by `--with-metadata` remain complete: yt-dlp keeps its cleaned `.info.json`, and Instaloader keeps its full uncompressed metadata JSON.

Comments are opt-in and bounded. The default limit is 100:

```bash
bun run blip download "https://www.youtube.com/watch?v=VIDEO_ID" \
  --provider yt-dlp \
  --metadata-only \
  --comments \
  --comment-limit 25
```

Blip applies the limit to returned comments and passes the limit to YouTube extraction. Other extractors may expose different comment behavior.

Playlists are not a supported public operation. Blip rejects known YouTube playlist and channel URLs, passes `--no-playlist`, and rejects playlist-shaped metadata responses. Explicit yt-dlp URLs should target one post; multi-video posts may still produce multiple output files.

## Authentication

### yt-dlp cookies

Configure a default Netscape-format cookies file for yt-dlp:

```text
BLIP_YTDLP_COOKIES_FILE=storage/private/yt-dlp-cookies.txt
```

Or override it for one explicit yt-dlp invocation:

```bash
bun run blip download "https://example.com/private-post" \
  --provider yt-dlp \
  --metadata-only \
  --cookies-file storage/private/yt-dlp-cookies.txt
```

Blip does not search browser profiles or recursively discover cookies. Cookie contents are never returned or logged, and configured cookie paths are redacted from process errors. Keep cookie files outside version control. yt-dlp info JSON may contain personal information and should also be handled as private data.

### Instaloader session

Authenticate directly with Instaloader and save a reusable session:

```bash
instaloader \
  --login your_username \
  --sessionfile storage/private/instagram.session
```

Then configure Blip:

```text
BLIP_INSTALOADER_USERNAME=your_username
BLIP_INSTALOADER_SESSION_FILE=storage/private/instagram.session
```

Or override both values for one explicit invocation:

```bash
bun run blip download "https://www.instagram.com/p/SHORTCODE/" \
  --provider instaloader \
  --username your_username \
  --session-file storage/private/instagram.session
```

Blip never accepts an Instagram password and never performs interactive login or 2FA. The username and session file must be supplied together. Anonymous access is attempted when neither is configured. Treat the session file as a credential and keep it outside version control.

## Configuration

```text
BLIP_ARIA2C_BINARY               executable name or path, default: aria2c
BLIP_YTDLP_BINARY                executable name or path, default: yt-dlp
BLIP_YTDLP_COOKIES_FILE          optional Netscape-format cookies file
BLIP_INSTALOADER_BINARY          executable name or path, default: instaloader
BLIP_INSTALOADER_USERNAME        optional Instagram username
BLIP_INSTALOADER_SESSION_FILE    optional existing Instaloader session file
BLIP_ENV_FILE                    optional explicit Blip environment file
BLIP_DOWNLOAD_DIR                shared download directory, default: current working directory
BLIP_DATABASE_PATH               SQLite cache database path, default: XDG data directory
BLIP_DATABASE_BUSY_TIMEOUT_MS    SQLite busy timeout, default: 5000
BLIP_SCRIPT_DIR                  script registry root, default: XDG data directory
BLIP_ARIA2C_TIMEOUT_MS           positive integer, default: 1800000
BLIP_BTCH_TIMEOUT_MS             positive integer, default: 30000
BLIP_TIKWM_TIMEOUT_MS            positive integer, default: 1800000
BLIP_YTDLP_TIMEOUT_MS            positive integer, default: 1800000
BLIP_INSTALOADER_TIMEOUT_MS      positive integer, default: 1800000
BLIP_BIFROST_BASE_URL            Bifrost API root, default: https://llm.notpa.id/v1
BLIP_BIFROST_API_KEY             optional Bifrost gateway credential
BLIP_IMAGE_OUTPUT_DIR            default image directory, default: current working directory
BLIP_VERTEX_IMAGE_MODEL          default Vertex Gemini image model
BLIP_VERTEX_IMAGE_TIMEOUT_MS     positive integer, default: 120000
BLIP_VIDEO_OUTPUT_DIR            default generated-video directory, default: current working directory
BLIP_VERTEX_VIDEO_MODEL          default Vertex Veo alias, default: vertex/veo-3.1-fast
BLIP_VERTEX_VIDEO_TIMEOUT_MS     positive integer total generation timeout, default: 600000
BLIP_BACKGROUND_REMOVAL_PROVIDER optional default: rembg or removebg
BLIP_REMOVEBG_API_KEY            optional remove.bg credential
BLIP_REMOVEBG_TIMEOUT_MS         positive integer, default: 60000
BLIP_LIBHEIF_DECODER_BINARY      executable name or path, default: heif-dec
BLIP_LIBHEIF_ENCODER_BINARY      executable name or path, default: heif-enc
BLIP_LIBHEIF_TIMEOUT_MS          positive integer, default: 120000
BLIP_FFMPEG_BINARY               executable name or path, default: ffmpeg
BLIP_FFPROBE_BINARY              executable name or path, default: ffprobe
BLIP_FFMPEG_TIMEOUT_MS           positive integer, default: 1800000
BLIP_GHOSTSCRIPT_BINARY          executable name or path, default: gs
BLIP_GHOSTSCRIPT_TIMEOUT_MS      positive integer, default: 1800000
BLIP_LIBREOFFICE_BINARY          executable name or path, default: libreoffice
BLIP_LIBREOFFICE_TIMEOUT_MS      positive integer, default: 300000
BLIP_PDFCPU_BINARY               executable name or path, default: pdfcpu
BLIP_PDFCPU_TIMEOUT_MS           positive integer, default: 1800000
BLIP_FETCH_PROVIDER              optional fetch default: exa or tavily
BLIP_FETCH_CACHE_TTL_MS          positive integer, default: 3600000
BLIP_PARSER_PROVIDER             optional parser default: llamaparse, markitdown, or paddleocr
BLIP_LLAMA_CLOUD_API_KEY         optional Llama Cloud credential for LlamaParse
BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN optional Baidu AI Studio access token for PaddleOCR
BLIP_MARKITDOWN_BINARY           executable name or path, default: markitdown
BLIP_MARKITDOWN_TIMEOUT_MS       positive integer, default: 300000
BLIP_SEARCH_PROVIDER             optional search default: serper, tavily, or exa
BLIP_SEARCH_CACHE_TTL_MS         positive integer, default: 300000
BLIP_SERPER_API_KEY              optional Serper credential
BLIP_SERPER_TIMEOUT_MS           positive integer, default: 30000
BLIP_TAVILY_API_KEY              optional Tavily credential shared by search and fetch
BLIP_TAVILY_TIMEOUT_MS           shared Tavily request timeout, default: 30000
BLIP_EXA_API_KEY                 optional Exa credential shared by search and fetch
BLIP_EXA_TIMEOUT_MS              shared Exa request timeout, default: 30000
BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS positive integer, default: 30000
BLIP_NEWS_PROVIDER               optional default: gnews, currents, or newsdata
BLIP_NEWS_LANGUAGE               optional two-letter language default
BLIP_NEWS_COUNTRY                optional two-letter country default
BLIP_NEWS_CACHE_TTL_MS           positive integer, default: 300000
BLIP_GNEWS_API_KEY               optional GNews credential
BLIP_GNEWS_TIMEOUT_MS            positive integer, default: 30000
BLIP_CURRENTS_API_KEY            optional Currents credential
BLIP_CURRENTS_TIMEOUT_MS         positive integer, default: 30000
BLIP_NEWSDATA_API_KEY            optional NewsData credential
BLIP_NEWSDATA_TIMEOUT_MS         positive integer, default: 30000
BLIP_STT_PROVIDER                optional default: groq or 9router
BLIP_GROQ_API_KEY                optional Groq credential shared by Groq capabilities
BLIP_DEEPGRAM_API_KEY            optional Deepgram credential shared by Deepgram capabilities
BLIP_GROQ_STT_MODEL              optional Groq STT model, default: whisper-large-v3-turbo
BLIP_GROQ_STT_TIMEOUT_MS         positive integer, default: 120000
BLIP_9ROUTER_BASE_URL            9Router API root, default: http://127.0.0.1:20128/v1
BLIP_9ROUTER_API_KEY             optional 9Router credential
BLIP_9ROUTER_STT_MODEL           optional default 9Router model ID
BLIP_9ROUTER_STT_TIMEOUT_MS      positive integer, default: 120000
BLIP_TTS_PROVIDER                optional default: deepgram or 9router
BLIP_TTS_OUTPUT_DIR              default text-to-speech directory, default: current working directory
BLIP_TTS_MODEL_CACHE_TTL_MS      positive integer model-catalog cache TTL, default: 3600000
BLIP_DEEPGRAM_TTS_MODEL          default Deepgram Aura or Flux model, default: aura-2-thalia-en
BLIP_DEEPGRAM_TTS_TIMEOUT_MS     positive integer, default: 120000
BLIP_9ROUTER_TTS_MODEL           optional default Edge, Google, or Inworld route model
BLIP_9ROUTER_TTS_TIMEOUT_MS      positive integer, default: 120000
BLIP_AUDIO_PLAYER_BINARY         playback executable name or path, default: ffplay
BLIP_AUDIO_PLAYER_TIMEOUT_MS     positive integer, default: 600000
BLIP_WEATHER_PROVIDER            optional default: open-meteo or weatherapi
BLIP_WEATHER_LOCATION            optional default place query
BLIP_WEATHER_CACHE_TTL_MS        positive integer, default: 900000
BLIP_OPEN_METEO_API_KEY          optional Open-Meteo customer credential
BLIP_OPEN_METEO_TIMEOUT_MS       positive integer, default: 30000
BLIP_WEATHERAPI_API_KEY          optional WeatherAPI credential
BLIP_WEATHERAPI_TIMEOUT_MS       positive integer, default: 30000
BLIP_DISCORD_WEBHOOK_URL         optional Discord webhook URL
BLIP_DISCORD_TIMEOUT_MS          positive integer, default: 10000
BLIP_TELEGRAM_BOT_TOKEN          optional Telegram bot credential
BLIP_TELEGRAM_CHAT_ID            optional default Telegram chat ID
BLIP_TELEGRAM_TIMEOUT_MS         positive integer, default: 10000
```

## Library usage

```ts
import { createBlip } from "./src/index.ts";

const blip = createBlip();

await blip.notifier.send({
  content: "Blip is ready",
});

await blip.qr.generate({
  content: "https://example.com",
});

const generatedImage = await blip.image.generate({
  prompt: "A small red cabin in a snowy forest",
  aspectRatio: "16:9",
});

const generatedVideo = await blip.video.generate({
  prompt: "Waves rolling onto a black-sand beach at sunset",
  model: "vertex/veo-3.1-fast",
  seconds: 4,
  aspectRatio: "16:9",
});

const search = await blip.search.search({
  query: "latest Bun release",
  maxResults: 5,
});

const translation = await blip.translation.translate({
  text: "Hello world",
  targetLanguage: "id",
});

const news = await blip.news.search({
  query: "AI regulation",
  maxResults: 5,
});

const headlines = await blip.news.headlines({
  category: "technology",
  country: "id",
});

const transcript = await blip.speechToText.transcribe({
  audio: {
    content: Bun.file("recording.wav"),
    fileName: "recording.wav",
  },
  timestamps: ["segment"],
});

const speech = await blip.textToSpeech.synthesize({
  text: "Hello from Blip",
  provider: "deepgram",
  model: "aura-2-thalia-en",
});

await blip.workflows.speakAndPlay.run({
  text: "Play this now",
});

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
  maxResolution: 720,
  writeMetadata: true,
  metadataFields: ["title", "uploader"],
});

const info = await blip.mediaDownloader.ytDlp.getMetadata({
  url: "https://www.youtube.com/watch?v=VIDEO_ID",
  metadataFields: ["title", "viewCount"],
  includeComments: true,
  commentLimit: 25,
});

const instagramPost = await blip.mediaDownloader.instaloader.download({
  url: "https://www.instagram.com/p/SHORTCODE/",
  writeMetadata: true,
  metadataFields: ["caption", "ownerUsername", "media"],
});

const instagramInfo = await blip.mediaDownloader.instaloader.getMetadata({
  url: "https://www.instagram.com/p/SHORTCODE/",
  metadataFields: ["shortcode", "mediaCount"],
});

const tikTokPost = await blip.mediaDownloader.tikwm.download({
  url: "https://www.tiktok.com/@USERNAME/photo/PHOTO_ID",
  itemSelection: [{ start: 1, end: 3 }],
  downloadMusic: true,
  writeMetadata: true,
});

const registered = await blip.scriptRegistry.add({
  sourcePath: "scripts/check-news.ts",
  name: "check-news",
  description: "Fetch recent news by topic",
  usage: "[--topic <name>] [--limit <number>]",
});

const scriptResult = await blip.scriptRegistry.run(registered.script.name, [
  "--topic",
  "technology",
  "--limit",
  "12",
]);
```

## Development

```bash
bun run format
bun run format:check
bun run typecheck
bun test
```

Read [`AGENTS.md`](AGENTS.md) before making changes. Read
[`docs/architecture.md`](docs/architecture.md) before changing code structure
or capability composition.
