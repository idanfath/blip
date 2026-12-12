# Downloads

Behavior and limits for `blip download`. Run `blip help download <provider>` for
options and metadata fields.

## Routing

The URL decides the provider. `--provider` overrides it.

| URL | Provider |
| --- | --- |
| Instagram post, reel, or TV | Instaloader |
| TikTok video, photo, story, or short link | TikWM |
| Xiaohongshu post, Threads post, Spotify track | BTCH |
| YouTube video | yt-dlp |
| Anything else (HTTP, HTTPS, FTP, SFTP) | aria2c |

A failure never falls back to another provider. Provider-specific options
require an explicit `--provider`.

TikWM and BTCH are unofficial third-party services, and Blip sends them the
target URL. Their availability and limits can change without notice.

## Selecting items

```bash
blip download "https://www.instagram.com/p/SHORTCODE/" --items 1-5 --exclude-items 3
```

`--items` and `--exclude-items` work on Instagram, Threads, and TikTok photo
posts without an explicit provider. Numbers start at 1 and accept ranges.
Exclusions apply after inclusions, and media keeps its original order. Invalid,
out-of-range, or empty selections fail. Metadata still describes the complete
post.

## Metadata

```bash
blip download "https://www.youtube.com/watch?v=VIDEO_ID" --provider yt-dlp --with-metadata
blip download "https://www.youtube.com/watch?v=VIDEO_ID" --provider yt-dlp --metadata-only --meta title,uploader
```

- `--with-metadata` writes complete metadata beside the media.
- `--metadata-only` prints JSON, or saves it when `--dir` is supplied.
  yt-dlp and Instaloader fail if the target JSON file already exists. Choose
  another directory to keep both copies.
- `--meta` filters the fields of `--metadata-only` output for yt-dlp and
  Instaloader. Without it, large collections such as `formats`, `comments`, and
  `media` are excluded.
- TikWM and BTCH do not support `--meta`.
- `--comments` is yt-dlp only and returns at most 100 comments by default. The
  extraction limit is passed to YouTube only. Other sites may behave
  differently.

## Provider notes

### aria2c

An explicit `--out` filename must be unused. Blip stages the download in the
destination directory and publishes it with a hard link, so the filesystem
must support hard links. A collision fails and preserves the existing file.
Without `--out`, aria2c manages filenames and Blip reports the directory.

### yt-dlp

Downloads at up to 1080p by default. Change it with `--resolution`. `--template`
sets the filename and rejects path separators, so use `--dir` for the folder.
Playlists and channels are rejected. One multi-video post may still produce
several files.

### Instaloader

Supports one post, reel, or legacy TV URL per command. Profiles, hashtags,
stories, highlights, feeds, and saved posts are not supported. Anonymous access
is attempted when no session is configured.

### TikWM

- Videos and stories download in HD without a watermark. Blip uses the standard
  no-watermark variant only when TikWM omits HD. Use
  `--quality hd|standard|watermarked` to choose.
- `--music` adds the source soundtrack. `--music-only` downloads only that.
  Source music can differ from the audio in the video.
- Stories are detected automatically.
- Blip makes one request per operation and does not retry rate limits. Reports
  consistently describe a limit of about one request per second.

### BTCH

- Threads accepts full post URLs and `/t/POST_ID` links. Carousels download every
  item exposed by the public Threads embed.
- Spotify audio comes from BTCH's third-party delivery chain, not from Spotify.
- Albums, playlists, and profiles are not supported.

## Authentication

### yt-dlp cookies

Set a Netscape-format cookies file, or pass `--cookies-file` for one command:

```env
BLIP_YTDLP_COOKIES_FILE=storage/private/yt-dlp-cookies.txt
```

Blip does not read browser profiles. Cookie contents are never logged, and
cookie paths are redacted from errors.

### Instaloader session

Create a session with Instaloader itself:

```bash
instaloader --login your_username --sessionfile storage/private/instagram.session
```

Then configure both values, or pass `--username` and `--session-file` together:

```env
BLIP_INSTALOADER_USERNAME=your_username
BLIP_INSTALOADER_SESSION_FILE=storage/private/instagram.session
```

Blip never accepts an Instagram password and never performs login or 2FA.

Treat cookie files, session files, and yt-dlp info JSON as private data. Keep
them outside version control.
