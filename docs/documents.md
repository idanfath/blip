# Documents

Behavior and limits for `blip pdf`, `blip office`, and `blip parse`. Run
`blip help pdf render` or any other operation for its options and examples.

## PDF processing

The operation decides the tool. There is no provider flag. Ghostscript handles
`compress` and `render`. pdfcpu handles everything else and runs with its user
configuration and network access disabled.

### Output rules

| Operation | Default output | `--replace` |
| --- | --- | --- |
| `compress` | `<source>-compressed.pdf` | Yes |
| `metadata set` | `<source>-metadata.pdf` | Yes |
| `metadata remove` | `<source>-metadata-removed.pdf` | Yes |
| `remove`, `reorder`, `rotate` | `<source>-removed.pdf`, `-reordered.pdf`, `-rotated.pdf` | Yes |
| `extract` | `<source>-extracted.pdf` | No |
| `create`, `merge` | None, `--out` is required | No |
| `render`, `split` | New `<source>-rendered` or `<source>-split` directory | No |

`--out` selects an explicit path and `--force` permits replacing it. Single-file
replacements keep regular-file permission bits and replace a destination
symlink itself. Render and split directories must not already exist. Output is
validated before it is committed.

### Compression

Output is committed only when it is a valid PDF smaller than the input. Levels
set image downsampling limits:

| Level | Color and grayscale | Monochrome |
| --- | --- | --- |
| `light` | 200 DPI | 600 DPI |
| `balanced` (default) | 150 DPI | 300 DPI |
| `strong` | 96 DPI | 200 DPI |

### Rendering

Rendering defaults to PNG at 150 DPI. JPEG defaults to quality 90. Files are
named `page-001.png` and so on by output order. With `--pages`, those numbers
are not the original page numbers. `--pages` uses Ghostscript page-list syntax.

### Metadata

Title, Author, Subject, keywords, and custom properties are editable.

- `--keyword` values replace the existing keyword set.
- `--property` sets or replaces the named properties and keeps the others.
- `metadata remove --all` removes every editable field. Producer, Creator, and
  dates are reported by `inspect` but are not managed.

### Creating from images

JPG, PNG, TIFF, and WebP inputs are supported. Explicit files keep argument
order. Directories are scanned non-recursively and sorted naturally, so `2.jpg`
comes before `10.jpg`. Each image becomes a page. pdfcpu decides how multi-page
TIFF files behave.

### Not supported

OCR, forms, annotations, encryption, signing, and watermarking.

## Office conversion

`blip office convert` turns one DOCX, PPTX, or XLSX file into a PDF with
LibreOffice. Each run uses a fresh temporary profile, so it does not conflict
with an open LibreOffice session or a concurrent conversion. Source files are
never replaced.

## Document parsing

`blip parse` converts one local file into normalized Markdown, text, or JSON. It
does not accept URLs, directories, globs, or batches.

| | `llamaparse` | `paddleocr` | `markitdown` |
| --- | --- | --- | --- |
| Runs | Llama Cloud V2 | Baidu AI Studio, PaddleOCR-VL-1.6 | Locally |
| Needs | `BLIP_LLAMA_CLOUD_API_KEY` | `BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN` | `markitdown` on `PATH` |
| Input | Documents | PDF and images up to 50 MiB | Documents |
| `--pages` | Yes | Yes | No |
| `--images` | Yes, except the `fast` tier | Yes | No |
| Own options | `--tier`, `--version`, `--prompt` | `--orientation-classify`, `--unwarp`, `--chart-recognition` | None |

`llamaparse` and `paddleocr` upload the file to a remote service.

The provider is the explicit `--provider`, then `BLIP_PARSER_PROVIDER`, then the
sole available provider. Provider-specific options require an explicit
`--provider`. Failure never falls back to another provider.

Install MarkItDown with the extras for your file types, or all of them:

```bash
uv tool install 'markitdown[all]'
```

See the [MarkItDown documentation](https://github.com/microsoft/markitdown) for
supported formats.

### LlamaParse tiers

| Tier | Use |
| --- | --- |
| `fast` | Text and JSON only, without embedded images |
| `cost_effective` | Cheaper AI-powered parsing |
| `agentic` (default) | AI-powered parsing with Markdown |
| `agentic_plus` | Richest AI-powered parsing |

`--prompt` requires a non-fast tier.

### Page limits and numbering

PaddleOCR can truncate at 100 pages without `--pages`. With `--pages`, one job
can parse up to 1000 pages. Its `pageNumber` values are sequential output order,
not source page numbers. MarkItDown does not expose page boundaries, so its JSON
has `pages: []`.

### Embedded images

```bash
blip parse report.pdf --out report.md --images report-images
```

`--images` saves embedded raster images and rewrites matching Markdown and HTML
image references relative to the output file. It requires `--out` with Markdown
or JSON. JSON contains image metadata and local paths, not image bytes.

Use a separate image directory. Blip stages the document and images before
publishing them. If publishing fails, Blip attempts to remove newly published
files and restore overwritten files. If rollback is incomplete, check for
`.*.blip-backup` files beside the outputs. Unrelated files in an existing image
directory are preserved. Publishing without `--force` requires a filesystem
that supports hard links.

Screenshots, layout crops, word-level grounding, form enrichment, and table XLSX
files are not exposed.
