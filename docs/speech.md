# Speech

Behavior and limits for `blip transcribe` and `blip speak`. Run
`blip help transcribe` or `blip help speak` for options and known models.

## Speech to text

| Provider | Configuration | Timestamps |
| --- | --- | --- |
| `groq` | `BLIP_GROQ_API_KEY` | `segment`, `word` |
| `9router` with `groq/*` | `BLIP_9ROUTER_BASE_URL`, `BLIP_9ROUTER_API_KEY` | `segment` |
| `9router` with `dg/*` | Same as above | None |

```bash
blip transcribe interview.mp4 --trim-silence --timestamps segment --format json --out transcript.json
```

- `.flac`, `.mp3`, `.mpga`, `.m4a`, `.ogg`, and `.wav` upload directly. Video and
  other audio formats become temporary WAV audio through FFmpeg first. Only the
  first audio stream is used.
- `--trim-silence` removes silence at the edges and keeps internal pauses. See
  [silence trimming](media.md#silence-trimming) for the thresholds.
- With `--trim-silence`, timestamps follow the processed audio, not the original
  media.
- Timestamps require JSON output. Unsupported timestamp requests fail instead of
  returning a weaker result.
- `--model` requires an explicit provider. The connected 9Router instance
  decides which models exist.

URLs, translation, streaming, and diarization are not supported.

## Text to speech

| Route | Model | Formats | Limit per request |
| --- | --- | --- | --- |
| Deepgram Aura | `aura-*` | MP3, WAV, Ogg Opus, FLAC, AAC | 2000 characters |
| Deepgram Flux | `flux-*` | MP3, WAV, Ogg Opus, FLAC, AAC | 2000 characters |
| 9Router Edge | `edge-tts/<voice>` | MP3 | 2000 characters |
| 9Router Google | `google-tts/<language>` | MP3 | 200 characters |
| 9Router Inworld | `inworld/<model>/<voice>` | MP3 | 2000 characters |

Deepgram needs `BLIP_DEEPGRAM_API_KEY` and defaults to `aura-2-thalia-en`.
9Router needs an explicit model or `BLIP_9ROUTER_TTS_MODEL`. Set
`BLIP_TTS_PROVIDER` when both are usable. `--speed` works with Aura only. Flux
uses Deepgram's Early Access route.

NVIDIA NIM, OpenRouter, Local Device, and ElevenLabs routes through 9Router are
unsupported because they were not reliable in testing.

### Listing models

```bash
blip speak --list-models --provider deepgram --route aura --language es
blip speak --list-models --provider 9router --route edge-tts --language id --json
```

Catalogs are cached for one hour (`BLIP_TTS_MODEL_CACHE_TTL_MS`). `--fresh`
bypasses the cache. Synthesized audio is never cached.

Aura and Edge catalogs are live. Flux and Google use built-in lists. Inworld
shows two verified models and adds voices when the connected 9Router instance
returns them. Otherwise it prints a warning, and that result is not cached.

### Playback

`--play` plays the audio with `ffplay`. Without `--out` nothing is kept. With
both, Blip synthesizes once, then saves and plays the same audio. There is no
separate playback command.
