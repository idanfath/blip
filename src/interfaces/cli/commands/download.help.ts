import {
  downloadProviders,
  instaloaderMetadataFields,
  ytDlpMetadataFields,
} from "@src/services/media-downloader/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const aria2cHelp: CliCommandSpec = {
  name: "aria2c",
  summary: "Direct file download options",
  usage: ["blip download <url> --provider aria2c [options]"],
  options: [
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Choose the destination directory",
    },
    {
      flags: ["--out"],
      valueName: "file-name",
      description: "Use a literal output filename",
    },
  ],
};

const ytDlpHelp: CliCommandSpec = {
  name: "yt-dlp",
  summary: "Supported media download and metadata options",
  usage: [
    "blip download <url> --provider yt-dlp [options]",
    "blip download <url> --provider yt-dlp --metadata-only [options]",
  ],
  options: [
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Choose the destination directory",
    },
    {
      flags: ["--template"],
      valueName: "template",
      description: "Set the yt-dlp output filename template",
    },
    {
      flags: ["--resolution"],
      valueName: "height",
      description: "Set the maximum video height",
      defaultValue: "1080",
    },
    {
      flags: ["--with-metadata"],
      description: "Download media and keep normalized metadata",
    },
    {
      flags: ["--metadata-only"],
      description: "Extract metadata without downloading media",
    },
    {
      flags: ["--meta"],
      valueName: "fields",
      description: "Select comma-separated normalized metadata fields",
      choices: ytDlpMetadataFields,
    },
    {
      flags: ["--comments"],
      description: "Include bounded comments in metadata",
    },
    {
      flags: ["--comment-limit"],
      valueName: "count",
      description: "Set the maximum returned comments",
      defaultValue: "100",
      notes: ["Requires --comments"],
    },
    {
      flags: ["--cookies-file"],
      valueName: "path",
      description: "Use an explicit Netscape-format cookies file",
    },
  ],
  notes: [
    "The comments metadata field requires --comments.",
    "--metadata-only does not accept --template or --resolution.",
  ],
};

const btchHelp: CliCommandSpec = {
  name: "btch",
  summary: "Xiaohongshu, Threads, and Spotify track download options",
  usage: [
    "blip download <url> --provider btch [options]",
    "blip download <url> --provider btch --metadata-only [options]",
  ],
  options: [
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Choose the destination directory",
    },
    {
      flags: ["--items"],
      valueName: "selection",
      description: "Select one-based Threads media items",
      notes: ["Accepts values such as 1, 1-3, or 1,3-5"],
    },
    {
      flags: ["--exclude-items"],
      valueName: "selection",
      description: "Exclude one-based Threads media items",
      notes: ["Uses all items when --items is omitted"],
    },
    {
      flags: ["--with-metadata"],
      description: "Download media and keep normalized metadata",
    },
    {
      flags: ["--metadata-only"],
      description: "Extract normalized metadata without downloading media",
    },
  ],
  notes: [
    "Supports Xiaohongshu posts, Threads posts and /t/ share links, and Spotify track URLs only.",
    "Threads carousel media is enriched from the public Threads embed page.",
    "BTCH is a remote third-party backend; target URLs are sent to that service.",
    "--meta is not supported because metadata differs by platform.",
  ],
};

const instaloaderHelp: CliCommandSpec = {
  name: "instaloader",
  summary: "Instagram post, reel, and metadata options",
  usage: [
    "blip download <instagram-url> --provider instaloader [options]",
    "blip download <instagram-url> --provider instaloader --metadata-only [options]",
  ],
  options: [
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Choose the destination directory",
    },
    {
      flags: ["--items"],
      valueName: "selection",
      description: "Select one-based Instagram media items",
      notes: ["Accepts values such as 1, 1-3, or 1,3-5"],
    },
    {
      flags: ["--exclude-items"],
      valueName: "selection",
      description: "Exclude one-based Instagram media items",
      notes: ["Uses all items when --items is omitted"],
    },
    {
      flags: ["--with-metadata"],
      description: "Download media and keep normalized metadata",
    },
    {
      flags: ["--metadata-only"],
      description: "Extract metadata without downloading media",
    },
    {
      flags: ["--meta"],
      valueName: "fields",
      description: "Select comma-separated normalized metadata fields",
      choices: instaloaderMetadataFields,
    },
    {
      flags: ["--username"],
      valueName: "name",
      description: "Use the username associated with an existing session",
      notes: ["Must be used with --session-file"],
    },
    {
      flags: ["--session-file"],
      valueName: "path",
      description: "Use an existing Instaloader session file",
      notes: ["Must be used with --username"],
    },
  ],
};

export const downloadHelp: CliCommandSpec = {
  name: "download",
  summary: "Download files and supported media",
  usage: ["blip download <url> [options]"],
  arguments: [
    {
      name: "url",
      description: "File, media, or supported Instagram URL",
    },
  ],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select a download provider",
      choices: downloadProviders,
      defaultValue: "auto",
    },
    {
      flags: ["--dir"],
      valueName: "path",
      description: "Choose the destination directory",
    },
    {
      flags: ["--items"],
      valueName: "selection",
      description: "Select one-based Instagram or Threads media items",
      notes: [
        "Accepts values such as 1, 1-3, or 1,3-5",
        "Works with automatic provider selection",
      ],
    },
    {
      flags: ["--exclude-items"],
      valueName: "selection",
      description: "Exclude one-based Instagram or Threads media items",
      notes: [
        "Uses all items when --items is omitted",
        "Works with automatic provider selection",
      ],
    },
    {
      flags: ["--out"],
      valueName: "file-name",
      description: "Set an aria2c literal filename",
      notes: ["Requires --provider aria2c"],
    },
    {
      flags: ["--template"],
      valueName: "template",
      description: "Set a yt-dlp output template",
      notes: ["Requires --provider yt-dlp"],
    },
    {
      flags: ["--resolution"],
      valueName: "height",
      description: "Set the yt-dlp maximum video height",
      notes: ["Requires --provider yt-dlp"],
    },
    {
      flags: ["--with-metadata"],
      description: "Download media and keep metadata",
      notes: ["Requires yt-dlp, Instaloader, or BTCH"],
    },
    {
      flags: ["--metadata-only"],
      description: "Extract metadata without downloading media",
      notes: ["Requires yt-dlp, Instaloader, or BTCH"],
    },
    {
      flags: ["--meta"],
      valueName: "fields",
      description: "Select provider-specific metadata fields",
      notes: [
        "See blip help download yt-dlp or instaloader; BTCH does not support --meta",
      ],
    },
    {
      flags: ["--comments"],
      description: "Include yt-dlp comments in metadata",
      notes: ["Requires --provider yt-dlp and metadata output"],
    },
    {
      flags: ["--comment-limit"],
      valueName: "count",
      description: "Limit yt-dlp comments",
      notes: ["Requires --comments"],
    },
    {
      flags: ["--cookies-file"],
      valueName: "path",
      description: "Use an explicit yt-dlp cookies file",
      notes: ["Requires --provider yt-dlp"],
    },
    {
      flags: ["--username"],
      valueName: "name",
      description: "Use an Instaloader session username",
      notes: ["Requires --provider instaloader and --session-file"],
    },
    {
      flags: ["--session-file"],
      valueName: "path",
      description: "Use an existing Instaloader session file",
      notes: ["Requires --provider instaloader and --username"],
    },
  ],
  topics: [aria2cHelp, ytDlpHelp, instaloaderHelp, btchHelp],
  notes: [
    "Provider-specific options require an explicit provider; --items and --exclude-items work with automatic Instagram and Threads routing.",
    "Use blip help download <provider> for focused provider details.",
  ],
};
