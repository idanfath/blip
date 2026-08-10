import {
  mediaCompressionLevels,
  mediaConvertFormats,
  mediaRemuxFormats,
  mediaThumbnailFormats,
  mediaVideoFormats,
} from "@src/services/media-processor/index.ts";

import type { CliCommandSpec, CliOptionSpec } from "../help/types.ts";

const outputOptions: readonly CliOptionSpec[] = [
  {
    flags: ["--out"],
    valueName: "path",
    description: "Write to an explicit output path",
  },
  {
    flags: ["--force"],
    description: "Overwrite an existing --out destination",
    notes: ["Requires --out"],
  },
];

const destinationOptions: readonly CliOptionSpec[] = [
  ...outputOptions,
  {
    flags: ["--replace"],
    description: "Replace the source after successful processing",
    notes: ["Cannot be combined with --out"],
  },
];

const inspectHelp: CliCommandSpec = {
  name: "inspect",
  summary: "Inspect normalized audio/video metadata with ffprobe",
  usage: ["blip media inspect <file> [--json]"],
  arguments: [{ name: "file", description: "Source media path" }],
  options: [
    {
      flags: ["--json"],
      description: "Print normalized media metadata as JSON",
    },
  ],
  examples: [
    { command: "blip media inspect recording.mp4" },
    { command: "blip media inspect recording.webm --json" },
  ],
};

const convertHelp: CliCommandSpec = {
  name: "convert",
  summary: "Convert audio or video with deterministic FFmpeg presets",
  usage: ["blip media convert <file> --to <format> [options]"],
  arguments: [{ name: "file", description: "Source media path" }],
  options: [
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select the output media format",
      choices: mediaConvertFormats,
    },
    ...destinationOptions,
  ],
  notes: [
    "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
    "Audio targets extract the first audio stream.",
    "Video targets use the first non-cover-art video and optional first audio stream.",
    "Subtitles, data, and attachments are not copied.",
  ],
  examples: [
    { command: "blip media convert recording.mkv --to mp4" },
    { command: "blip media convert recording.mp4 --to mp3" },
  ],
};

const compressHelp: CliCommandSpec = {
  name: "compress",
  summary: "Compress video to MP4 with a fixed quality preset",
  usage: ["blip media compress <file> [options]"],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    {
      flags: ["--level"],
      valueName: "level",
      description: "Choose compression strength",
      choices: mediaCompressionLevels,
      defaultValue: "balanced",
    },
    ...destinationOptions,
  ],
  notes: [
    "Output is MP4 with H.264 video and optional AAC audio.",
    "Light preserves more quality; strong produces smaller, lower-quality output.",
    "Compression fails without committing output when the result is not smaller.",
  ],
  examples: [
    { command: "blip media compress recording.mov" },
    { command: "blip media compress recording.mp4 --level strong --replace" },
  ],
};

const trimHelp: CliCommandSpec = {
  name: "trim",
  summary: "Accurately cut a video by re-encoding the selected range",
  usage: ["blip media trim <file> --start <time> --end <time> [options]"],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    {
      flags: ["--start"],
      valueName: "time",
      description: "Set inclusive start timestamp",
    },
    {
      flags: ["--end"],
      valueName: "time",
      description: "Set exclusive end timestamp",
    },
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select output video format",
      choices: mediaVideoFormats,
      defaultValue: "mp4",
    },
    ...destinationOptions,
  ],
  notes: [
    "Times accept seconds or [HH:]MM:SS[.sss].",
    "Trim re-encodes for accurate cuts; it is not stream copy.",
    "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
  ],
  examples: [
    {
      command:
        "blip media trim recording.mp4 --start 00:01:20 --end 00:02:10",
    },
    {
      command:
        "blip media trim recording.mkv --start 15.5 --end 45 --to webm",
    },
  ],
};

const remuxHelp: CliCommandSpec = {
  name: "remux",
  summary: "Change container without re-encoding streams",
  usage: ["blip media remux <file> --to <format> [options]"],
  arguments: [{ name: "file", description: "Source media path" }],
  options: [
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select target container",
      choices: mediaRemuxFormats,
    },
    ...destinationOptions,
  ],
  notes: [
    "Every input stream is copied without quality loss.",
    "Operation fails when target container cannot hold an input codec or stream.",
    "No automatic conversion fallback occurs.",
  ],
  examples: [
    { command: "blip media remux recording.mkv --to mp4" },
    { command: "blip media remux recording.mp4 --to mkv" },
  ],
};

const thumbnailHelp: CliCommandSpec = {
  name: "thumbnail",
  summary: "Extract one video frame at a timestamp",
  usage: ["blip media thumbnail <file> --at <time> [options]"],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    {
      flags: ["--at"],
      valueName: "time",
      description: "Select frame timestamp",
    },
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select image format",
      choices: mediaThumbnailFormats,
      defaultValue: "jpeg",
    },
    ...outputOptions,
  ],
  notes: [
    "Times accept seconds or [HH:]MM:SS[.sss].",
    "Thumbnail output cannot replace the source video.",
  ],
  examples: [
    { command: "blip media thumbnail recording.mp4 --at 30" },
    {
      command:
        "blip media thumbnail recording.mp4 --at 00:01:15.5 --to png",
    },
  ],
};

export const mediaHelp: CliCommandSpec = {
  name: "media",
  summary: "Inspect and transform audio or video with FFmpeg",
  usage: ["blip media <operation> [options]"],
  runnable: false,
  subcommands: [
    inspectHelp,
    convertHelp,
    compressHelp,
    trimHelp,
    remuxHelp,
    thumbnailHelp,
  ],
};
