# Images, audio, and video

Behavior and limits for `blip image`, `blip audio`, and `blip video`. Run
`blip help image convert` or any other operation for its options and examples.

## Output rules

Every transform follows the same rules:

- Without a flag, output is a derived sibling such as `photo-compressed.jpg` or
  `recording-trimmed.mp4`. Conversion and remux keep the name and change the
  extension.
- `--out <path>` selects an explicit destination. Existing files are preserved
  unless `--force` is also supplied.
- `--replace` replaces the source, and only after the operation succeeds. A
  format-changing replacement writes the new extension first, then removes the
  old source. If source removal fails, both files can remain.
- Single-file overwrites replace the named entry, leaving other hard links and
  symlink targets untouched. Replacements keep the regular file's permission
  bits, including when `--replace` changes the extension.
- Blip attempts to remove temporary files after success or failure. See
  [file publication](architecture.md#files) for filesystem and rollback limits.

`video thumbnail` and `audio split` do not support `--replace`.

## Image generation

Image generation uses Vertex Gemini models through Bifrost and needs
`BLIP_BIFROST_API_KEY`.

```bash
blip image generate "A geometric blue poster" --aspect 16:9
blip image generate "Combine the subject and setting" --image subject.png --image setting.webp
```

- Each request returns exactly one PNG. Responses with zero or several images
  are rejected.
- Up to 14 PNG, JPEG, WebP, HEIC, or HEIF references are accepted, at most 7 MB
  each. Input order is preserved.
- `--aspect` is rejected with reference images because the deployed multipart
  route ignores it.
- `n`, `seed`, `image_size`, `temperature`, and `top_p` are not exposed. The
  deployed gateway ignores or rejects them, or gives non-deterministic results.

## Image transforms

Sharp handles JPEG, PNG, WebP, AVIF, and TIFF.

- `resize` accepts the fit modes `cover`, `contain`, `fill`, `inside`, and
  `outside` when both dimensions are present.
- Quality ranges from 1 through 100. PNG quality enables palette quantization.
  PNG compression without a quality value is lossless.

### HEIC

HEIC conversion uses libheif and is deliberately narrow: HEIC to JPEG or PNG,
and JPEG or PNG to HEIC. It is selected automatically from the file extension or
`--to heic`.

- `--quality` controls HEIC encoding and HEIC-to-JPEG output. HEIC-to-PNG
  rejects it.
- Conversion is not a lossless metadata round trip. EXIF, XMP, thumbnails, depth
  data, auxiliary images, HDR information, and higher bit depth may be lost.
- JPEG cannot preserve transparency. Choose PNG when alpha matters.
- Files that make libheif emit several primary images are rejected. Auxiliary
  items the decoder does not emit are ignored.
- libheif security limits stay enabled, and the source is preserved on failure.

Install libheif 1.21.2 or newer with HEVC codec support, then run `blip doctor`
to check the decoder, encoder, and codecs. Package names and codec availability
vary by distribution. Installations that expose `heif-convert` instead of
`heif-dec` must select it with `BLIP_LIBHEIF_DECODER_BINARY=heif-convert`.

### Background removal

`image rmbg` always produces PNG. The provider is the explicit `--provider`,
then `BLIP_BACKGROUND_REMOVAL_PROVIDER`, then the sole usable provider. Two
usable providers without a selection is an error.

- `rembg` runs locally. Install it with the CPU, NVIDIA GPU, or ROCm backend for
  your machine. It downloads and stores ONNX models on first use. `--model`
  requires this provider.
- `removebg` uploads the image to the remove.bg API and needs
  `BLIP_REMOVEBG_API_KEY`. PNG output is limited to 10 megapixels.

## Video generation

Video generation uses Veo through Bifrost with the same credential as image
generation.

```bash
blip video generate "Night traffic in a neon city" --seconds 8 --aspect 9:16 --out city.mp4
```

- `16:9` is sent as `1280x720` and `9:16` as `720x1280`.
- Generation is asynchronous. Blip creates one job, polls it, validates the MP4,
  and writes only a completed video.
- Access may differ by model alias. Blip does not fall back to another model.
- Only text-to-video is supported. Image references, negative prompts, seeds,
  audio controls, higher resolutions, remixing, and video-to-video are not.

## Audio and video transforms

FFmpeg and ffprobe handle all audio and video operations. MP4 output uses
H.264 and AAC. WebM output uses VP9 and Opus. Conversion selects the first
non-cover-art video stream and the optional first audio stream. Subtitles, data
streams, and attachments are not copied.

Raw FFmpeg arguments, custom codecs, filter graphs, and hardware encoding are
not exposed.

| Operation | Behavior |
| --- | --- |
| `inspect` | Returns normalized container and stream data, not the raw ffprobe payload. |
| `video compress` | Quality-based H.264 presets, not a target file size. Commits only when the result is smaller. |
| `video trim` | Re-encodes for accurate cuts. Stream-copy trimming is unavailable because cuts would depend on keyframes. |
| `video resize` | Preserves aspect ratio. Takes one even dimension or an even bounding box. |
| `video crop` | Width and height must be even, and the rectangle must fit inside the source. |
| `video rotate` | Quarter turns are exact. Other angles expand the canvas and fill uncovered pixels with black. |
| `remux` | Copies every stream to MP4, MKV, or WebM. Fails if the container cannot hold a stream and never converts. |
| `video thumbnail` | Extracts one JPEG or PNG frame. |

Video times accept seconds or `[HH:]MM:SS[.sss]`. Audio times also accept
suffixes such as `30s` and `20m`.

### Silence trimming

`audio convert --trim-silence` removes leading and trailing silence and keeps
internal pauses. Silence means audio below -50 dB for at least 0.1 seconds.
Blip keeps 0.05 seconds of padding at each edge. Transcription uses the same
preset.

### Audio splitting

```bash
blip audio split speech.flac --duration 20m --strategy silence-before --out-dir chunks
```

Splitting preserves the input format.

- `fixed` cuts exactly at the requested duration.
- `silence-before` searches backward from each target and normally splits at the
  midpoint of qualifying silence. If the target is already inside silence, it
  uses the target. It never exceeds `--duration`, and uses the exact target when
  the search window has no silence.

`manifest.json` is always written. It is the authoritative ordered part list and
source-time offset map. The output directory may already exist. `--force`
overwrites only colliding parts and the manifest, so older unlisted files can
remain. Read the manifest instead of scanning filenames.
