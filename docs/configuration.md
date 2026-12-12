# Configuration

Blip is configured with environment variables. Copy
[`.env.example`](../.env.example) as a starting point. Every variable is
optional, and a capability needs only its own credentials.

## Where values come from

From highest to lowest priority:

1. The process environment.
2. `.env` in the current working directory, loaded by Bun.
3. The file named by `BLIP_ENV_FILE`, or `blip/.env` under the XDG config
   directory when `BLIP_ENV_FILE` is unset.

A missing default file is ignored. A missing `BLIP_ENV_FILE` is an error.

Generated files and downloads go to the current working directory unless an
output directory is set. `.env.example` points them to `storage/` for
development.

Never commit credentials, cookie files, or session files. See
[download authentication](downloads.md#authentication) for yt-dlp and
Instaloader.

## Checking your setup

```bash
blip doctor
```

Doctor checks local tools and provider configuration. It does not contact
external APIs or print credentials. Missing optional tools and integrations are
warnings. A selected provider without its required configuration, or a partial
Telegram configuration, is a failure. Doctor counts an installed MarkItDown
executable alongside configured remote parsers. When several are available,
set `BLIP_PARSER_PROVIDER` or pass `--provider` to `blip parse`.

## Installed files

The Linux x64 installer requires glibc, curl, GNU coreutils, grep, getconf
and a home filesystem supporting hard links for first installation. It
does not use sudo or edit shell startup files. If needed, add
`export PATH="$HOME/.local/bin:$PATH"` to your shell profile.
Run `blip doctor` to check optional dependencies.

`blip update` checks the latest stable GitHub release for a newer version.
Run it from the managed executable. This includes binaries built with
`bun run install-cli`. Updating a local build replaces it with a release build.
A standalone copy elsewhere or a source invocation cannot self-update.
On repeat runs, `install.sh` checks the managed binary at `~/.local/bin/blip`
regardless of PATH. A current or newer binary only needs a version check.
Use `sh install.sh --force` to reinstall the current release or repair a
managed binary that cannot report its version. In the latter case the
installer cannot detect a downgrade. A known newer version is always kept.
The installer refuses to overwrite an untracked executable or a symlink.
For an older untracked installation, move the old binary aside first.

`sh install.sh --skill` creates `~/.agents` if needed and explicitly requests
skill installation. Use `blip skill install --target agents` after updates
to refresh the skill. A failed skill install leaves the binary installed.

`XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, and `XDG_STATE_HOME`
accept absolute paths.
Unset, empty, or relative values use the defaults below. `~` means the supplied
`HOME`, or the system home directory when `HOME` is unset or empty. To keep
using files created by an older version with a relative XDG setting, set that
variable to the absolute path of the previous directory.

| Path | Content | Removed by `blip uninstall` |
| --- | --- | --- |
| `~/.local/bin/blip` | Executable | Yes |
| `${XDG_STATE_HOME:-~/.local/state}/blip/install.json` | Installation manifest | Yes |
| `${XDG_CONFIG_HOME:-~/.config}/blip/.env` | Your configuration | No |
| `${XDG_DATA_HOME:-~/.local/share}/blip/` | Cache database and scripts | No |
| `${XDG_CACHE_HOME:-~/.cache}/blip/sharp/` | Sharp runtime, unpacked on first image operation | No |

Uninstall also removes shell completions and agent skills recorded in the
manifest.

## Variables

Values ending in `_MS` are positive integers in milliseconds. Values ending in
`_BINARY` accept an executable name or a path.

### General

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_ENV_FILE` | Explicit Blip environment file | None |
| `BLIP_DATABASE_PATH` | SQLite cache database path | XDG data directory |
| `BLIP_DATABASE_BUSY_TIMEOUT_MS` | SQLite busy timeout | `5000` |
| `BLIP_SCRIPT_DIR` | Script registry root | XDG data directory |

### Downloads

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_DOWNLOAD_DIR` | Shared download directory | Current working directory |
| `BLIP_ARIA2C_BINARY` | Executable name or path | `aria2c` |
| `BLIP_ARIA2C_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_YTDLP_BINARY` | Executable name or path | `yt-dlp` |
| `BLIP_YTDLP_COOKIES_FILE` | Netscape-format cookies file | None |
| `BLIP_YTDLP_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_INSTALOADER_BINARY` | Executable name or path | `instaloader` |
| `BLIP_INSTALOADER_USERNAME` | Instagram username | None |
| `BLIP_INSTALOADER_SESSION_FILE` | Existing Instaloader session file | None |
| `BLIP_INSTALOADER_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_TIKWM_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_BTCH_TIMEOUT_MS` | Timeout | `30000` |

### Image and video generation

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_BIFROST_BASE_URL` | Bifrost API root | `https://llm.notpa.id/v1` |
| `BLIP_BIFROST_API_KEY` | Bifrost gateway credential | None |
| `BLIP_IMAGE_OUTPUT_DIR` | Default image directory | Current working directory |
| `BLIP_VIDEO_OUTPUT_DIR` | Default generated-video directory | Current working directory |
| `BLIP_VERTEX_IMAGE_MODEL` | Default Vertex Gemini image model | `vertex/gemini-3.1-flash-image` |
| `BLIP_VERTEX_IMAGE_TIMEOUT_MS` | Timeout | `120000` |
| `BLIP_VERTEX_VIDEO_MODEL` | Default Vertex Veo alias | `vertex/veo-3.1-fast` |
| `BLIP_VERTEX_VIDEO_TIMEOUT_MS` | Total generation timeout | `600000` |

### Image processing

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_BACKGROUND_REMOVAL_PROVIDER` | Default provider: rembg or removebg | None |
| `BLIP_REMOVEBG_API_KEY` | remove.bg credential | None |
| `BLIP_REMOVEBG_TIMEOUT_MS` | Timeout | `60000` |
| `BLIP_LIBHEIF_DECODER_BINARY` | Executable name or path | `heif-dec` |
| `BLIP_LIBHEIF_ENCODER_BINARY` | Executable name or path | `heif-enc` |
| `BLIP_LIBHEIF_TIMEOUT_MS` | Timeout | `120000` |

### Audio and video processing

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_FFMPEG_BINARY` | Executable name or path | `ffmpeg` |
| `BLIP_FFMPEG_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_FFPROBE_BINARY` | Executable name or path | `ffprobe` |
| `BLIP_AUDIO_PLAYER_BINARY` | Playback executable name or path | `ffplay` |
| `BLIP_AUDIO_PLAYER_TIMEOUT_MS` | Timeout | `600000` |

### Documents

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_GHOSTSCRIPT_BINARY` | Executable name or path | `gs` |
| `BLIP_GHOSTSCRIPT_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_LIBREOFFICE_BINARY` | Executable name or path | `libreoffice` |
| `BLIP_LIBREOFFICE_TIMEOUT_MS` | Timeout | `300000` |
| `BLIP_PDFCPU_BINARY` | Executable name or path | `pdfcpu` |
| `BLIP_PDFCPU_TIMEOUT_MS` | Timeout | `1800000` |
| `BLIP_PARSER_PROVIDER` | Default provider: llamaparse, markitdown, or paddleocr | None |
| `BLIP_LLAMA_CLOUD_API_KEY` | Llama Cloud credential for LlamaParse | None |
| `BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN` | Baidu AI Studio access token for PaddleOCR | None |
| `BLIP_MARKITDOWN_BINARY` | Executable name or path | `markitdown` |
| `BLIP_MARKITDOWN_TIMEOUT_MS` | Timeout | `300000` |

### Search and fetch

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_SEARCH_PROVIDER` | Default provider: serper, tavily, or exa | None |
| `BLIP_SEARCH_CACHE_TTL_MS` | Result cache lifetime | `300000` |
| `BLIP_FETCH_PROVIDER` | Default provider: exa or tavily | None |
| `BLIP_FETCH_CACHE_TTL_MS` | Result cache lifetime | `3600000` |
| `BLIP_SERPER_API_KEY` | Serper credential | None |
| `BLIP_SERPER_TIMEOUT_MS` | Timeout | `30000` |
| `BLIP_TAVILY_API_KEY` | Tavily credential shared by search and fetch | None |
| `BLIP_TAVILY_TIMEOUT_MS` | Shared Tavily request timeout | `30000` |
| `BLIP_EXA_API_KEY` | Exa credential shared by search and fetch | None |
| `BLIP_EXA_TIMEOUT_MS` | Shared Exa request timeout | `30000` |

### News

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_NEWS_PROVIDER` | Default provider: gnews, currents, or newsdata | None |
| `BLIP_NEWS_LANGUAGE` | Two-letter language default | None |
| `BLIP_NEWS_COUNTRY` | Two-letter country default | None |
| `BLIP_NEWS_CACHE_TTL_MS` | Result cache lifetime | `300000` |
| `BLIP_GNEWS_API_KEY` | GNews credential | None |
| `BLIP_GNEWS_TIMEOUT_MS` | Timeout | `30000` |
| `BLIP_CURRENTS_API_KEY` | Currents credential | None |
| `BLIP_CURRENTS_TIMEOUT_MS` | Timeout | `30000` |
| `BLIP_NEWSDATA_API_KEY` | NewsData credential | None |
| `BLIP_NEWSDATA_TIMEOUT_MS` | Timeout | `30000` |

### Weather

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_WEATHER_PROVIDER` | Default provider: open-meteo or weatherapi | None |
| `BLIP_WEATHER_LOCATION` | Default place query | None |
| `BLIP_WEATHER_CACHE_TTL_MS` | Result cache lifetime | `900000` |
| `BLIP_WEATHERAPI_API_KEY` | WeatherAPI credential | None |
| `BLIP_WEATHERAPI_TIMEOUT_MS` | Timeout | `30000` |
| `BLIP_OPEN_METEO_API_KEY` | Open-Meteo customer credential | None |
| `BLIP_OPEN_METEO_TIMEOUT_MS` | Timeout | `30000` |

### Translation

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS` | Timeout | `30000` |

### Speech

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_STT_PROVIDER` | Default provider: groq or 9router | None |
| `BLIP_TTS_PROVIDER` | Default provider: deepgram or 9router | None |
| `BLIP_TTS_OUTPUT_DIR` | Default text-to-speech directory | Current working directory |
| `BLIP_TTS_MODEL_CACHE_TTL_MS` | Model catalog cache lifetime | `3600000` |
| `BLIP_GROQ_API_KEY` | Groq credential shared by Groq capabilities | None |
| `BLIP_GROQ_STT_MODEL` | Groq STT model | `whisper-large-v3-turbo` |
| `BLIP_GROQ_STT_TIMEOUT_MS` | Timeout | `120000` |
| `BLIP_DEEPGRAM_API_KEY` | Deepgram credential shared by Deepgram capabilities | None |
| `BLIP_DEEPGRAM_TTS_MODEL` | Default Deepgram Aura or Flux model | `aura-2-thalia-en` |
| `BLIP_DEEPGRAM_TTS_TIMEOUT_MS` | Timeout | `120000` |
| `BLIP_9ROUTER_BASE_URL` | 9Router API root | `http://127.0.0.1:20128/v1` |
| `BLIP_9ROUTER_API_KEY` | 9Router credential | None |
| `BLIP_9ROUTER_STT_MODEL` | Default 9Router model ID | None |
| `BLIP_9ROUTER_STT_TIMEOUT_MS` | Timeout | `120000` |
| `BLIP_9ROUTER_TTS_MODEL` | Default Edge, Google, or Inworld route model | None |
| `BLIP_9ROUTER_TTS_TIMEOUT_MS` | Timeout | `120000` |

### Notifications

| Variable | Purpose | Default |
| --- | --- | --- |
| `BLIP_DISCORD_WEBHOOK_URL` | Discord webhook URL | None |
| `BLIP_DISCORD_TIMEOUT_MS` | Timeout | `10000` |
| `BLIP_TELEGRAM_BOT_TOKEN` | Telegram bot credential | None |
| `BLIP_TELEGRAM_CHAT_ID` | Default Telegram chat ID | None |
| `BLIP_TELEGRAM_TIMEOUT_MS` | Timeout | `10000` |
