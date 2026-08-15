import {
  mediaAudioFormats,
  mediaCompressionLevels,
  mediaRemuxFormats,
  mediaThumbnailFormats,
  mediaVideoFormats,
} from "@src/services/media-processor/index.ts";
import {
  vertexVideoModels,
  videoAspectRatios,
  videoGenerationSeconds,
} from "@src/services/video/index.ts";

import type { CliCommandSpec, CliOptionSpec } from "../help/types.ts";

type MediaCommandDomain = "audio" | "video";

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

function createInspectHelp(domain: MediaCommandDomain): CliCommandSpec {
  const example = domain === "video" ? "recording.mp4" : "song.flac";
  return {
    name: "inspect",
    summary: `Inspect normalized ${domain} metadata with ffprobe`,
    usage: [`blip ${domain} inspect <file> [--json]`],
    arguments: [{ name: "file", description: `Source ${domain} path` }],
    options: [
      {
        flags: ["--json"],
        description: "Print normalized stream metadata as JSON",
      },
    ],
    examples: [
      { command: `blip ${domain} inspect ${example}` },
      { command: `blip ${domain} inspect ${example} --json` },
    ],
  };
}

function createConvertHelp(domain: MediaCommandDomain): CliCommandSpec {
  const video = domain === "video";
  return {
    name: "convert",
    summary: video
      ? "Convert video with deterministic FFmpeg presets"
      : "Convert or extract audio with deterministic FFmpeg presets",
    usage: [`blip ${domain} convert <file> --to <format> [options]`],
    arguments: [{ name: "file", description: "Source media path" }],
    options: [
      {
        flags: ["--to"],
        valueName: "format",
        description: `Select output ${domain} format`,
        choices: video ? mediaVideoFormats : mediaAudioFormats,
      },
      ...(video
        ? []
        : [
            {
              flags: ["--trim-silence"],
              description:
                "Trim leading and trailing silence while preserving internal pauses",
            },
          ]),
      ...destinationOptions,
    ],
    notes: video
      ? [
          "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
          "First non-cover-art video and optional first audio stream are selected.",
          "Subtitles, data, and attachments are not copied.",
        ]
      : [
          "First audio stream is selected from audio or video input.",
          "Silence trimming detects audio below -50 dB for at least 0.1 seconds and keeps 0.05 seconds of edge padding.",
          "Video, subtitles, data, and attachments are not copied.",
        ],
    examples: video
      ? [
          { command: "blip video convert recording.mkv --to mp4" },
          { command: "blip video convert recording.mp4 --to webm" },
        ]
      : [
          {
            command:
              "blip audio convert recording.mp4 --to wav --trim-silence --out trimmed.wav",
          },
          { command: "blip audio convert song.wav --to opus" },
        ],
  };
}

function createRemuxHelp(domain: MediaCommandDomain): CliCommandSpec {
  return {
    name: "remux",
    summary: `Change ${domain} container without re-encoding streams`,
    usage: [`blip ${domain} remux <file> --to <format> [options]`],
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
    examples:
      domain === "video"
        ? [
            { command: "blip video remux recording.mkv --to mp4" },
            { command: "blip video remux recording.mp4 --to mkv" },
          ]
        : [
            { command: "blip audio remux song.webm --to mkv" },
            { command: "blip audio remux song.mkv --to webm" },
          ],
  };
}

const generateHelp: CliCommandSpec = {
  name: "generate",
  summary: "Generate an MP4 video with Vertex Veo through Bifrost",
  usage: ["blip video generate <prompt> [options]"],
  arguments: [{ name: "prompt", description: "Text description of the video" }],
  options: [
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select Vertex Veo model alias",
      choices: vertexVideoModels,
      defaultValue: "vertex/veo-3.1-fast",
    },
    {
      flags: ["--seconds"],
      valueName: "seconds",
      description: "Set generated video duration",
      choices: videoGenerationSeconds.map(String),
      defaultValue: "4",
    },
    {
      flags: ["--aspect"],
      valueName: "ratio",
      description: "Set generated video aspect ratio",
      choices: videoAspectRatios,
      defaultValue: "16:9",
    },
    ...outputOptions,
    {
      flags: ["--json"],
      description: "Print normalized generation metadata as JSON",
    },
  ],
  notes: [
    "Generation is asynchronous; Blip waits for completion and downloads one MP4.",
    "Bifrost resolves the Veo aliases to the configured Vertex deployment.",
    "Without --out, output uses BLIP_VIDEO_OUTPUT_DIR or the current working directory.",
  ],
  examples: [
    { command: 'blip video generate "Waves at sunset"' },
    {
      command:
        'blip video generate "Vertical city timelapse" --aspect 9:16 --seconds 6',
    },
  ],
};

const compressHelp: CliCommandSpec = {
  name: "compress",
  summary: "Compress video to MP4 with a fixed quality preset",
  usage: ["blip video compress <file> [options]"],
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
    { command: "blip video compress recording.mov" },
    { command: "blip video compress recording.mp4 --level strong --replace" },
  ],
};

const trimHelp: CliCommandSpec = {
  name: "trim",
  summary: "Accurately cut video by re-encoding the selected range",
  usage: ["blip video trim <file> --start <time> --end <time> [options]"],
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
      command: "blip video trim recording.mp4 --start 00:01:20 --end 00:02:10",
    },
    {
      command: "blip video trim recording.mkv --start 15.5 --end 45 --to webm",
    },
  ],
};

const thumbnailHelp: CliCommandSpec = {
  name: "thumbnail",
  summary: "Extract one video frame at a timestamp",
  usage: ["blip video thumbnail <file> --at <time> [options]"],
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
    { command: "blip video thumbnail recording.mp4 --at 30" },
    {
      command: "blip video thumbnail recording.mp4 --at 00:01:15.5 --to png",
    },
  ],
};

const resizeHelp: CliCommandSpec = {
  name: "resize",
  summary: "Resize video while preserving its aspect ratio",
  usage: ["blip video resize <file> [--width <px>] [--height <px>] [options]"],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    {
      flags: ["--width"],
      valueName: "px",
      description: "Set maximum even output width",
    },
    {
      flags: ["--height"],
      valueName: "px",
      description: "Set maximum even output height",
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
    "At least one dimension is required; both dimensions form a bounding box.",
    "Aspect ratio is preserved and output dimensions remain even.",
    "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
  ],
  examples: [
    { command: "blip video resize recording.mp4 --width 1280" },
    {
      command:
        "blip video resize recording.mkv --width 1280 --height 720 --to webm",
    },
  ],
};

const cropHelp: CliCommandSpec = {
  name: "crop",
  summary: "Crop an exact rectangle from video",
  usage: [
    "blip video crop <file> --left <px> --top <px> --width <px> --height <px> [options]",
  ],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    { flags: ["--left"], valueName: "px", description: "Set left offset" },
    { flags: ["--top"], valueName: "px", description: "Set top offset" },
    {
      flags: ["--width"],
      valueName: "px",
      description: "Set even crop width",
    },
    {
      flags: ["--height"],
      valueName: "px",
      description: "Set even crop height",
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
    "Crop rectangle must fit within source dimensions.",
    "Width and height must be positive even integers for portable video encoding.",
    "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
  ],
  examples: [
    {
      command:
        "blip video crop recording.mp4 --left 100 --top 50 --width 1280 --height 720",
    },
  ],
};

const rotateHelp: CliCommandSpec = {
  name: "rotate",
  summary: "Rotate video clockwise with an expanded canvas",
  usage: ["blip video rotate <file> --degrees <number> [options]"],
  arguments: [{ name: "file", description: "Source video path" }],
  options: [
    {
      flags: ["--degrees"],
      valueName: "number",
      description: "Set non-negative clockwise rotation",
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
    "Angles are normalized to one full turn.",
    "Canvas expands to avoid clipping; uncovered pixels are black.",
    "MP4 uses H.264/AAC; WebM uses VP9/Opus.",
  ],
  examples: [
    { command: "blip video rotate recording.mp4 --degrees 90" },
    { command: "blip video rotate recording.mp4 --degrees 45 --to webm" },
  ],
};

export const audioHelp: CliCommandSpec = {
  name: "audio",
  summary: "Inspect and transform audio with FFmpeg",
  usage: ["blip audio <operation> [options]"],
  runnable: false,
  subcommands: [
    createInspectHelp("audio"),
    createConvertHelp("audio"),
    createRemuxHelp("audio"),
  ],
};

export const videoHelp: CliCommandSpec = {
  name: "video",
  summary: "Generate video with Veo or inspect and transform it with FFmpeg",
  usage: ["blip video <operation> [options]"],
  runnable: false,
  subcommands: [
    generateHelp,
    createInspectHelp("video"),
    createConvertHelp("video"),
    compressHelp,
    trimHelp,
    createRemuxHelp("video"),
    thumbnailHelp,
    resizeHelp,
    cropHelp,
    rotateHelp,
  ],
};
