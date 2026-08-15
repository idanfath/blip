import {
  groqSpeechToTextModels,
  knownNineRouterDeepgramSpeechToTextModels,
  knownNineRouterGroqSpeechToTextModels,
  speechTimestampGranularities,
  speechToTextProviders,
} from "@src/services/speech-to-text/index.ts";

import type { CliCommandSpec } from "../help/types.ts";
import { transcriptionOutputFormats } from "./transcribe.ts";

export const transcribeHelp: CliCommandSpec = {
  name: "transcribe",
  summary: "Transcribe a local audio or video file",
  usage: ["blip transcribe <media-path> [options]"],
  arguments: [
    {
      name: "media-path",
      description: "Path to a local audio or video file",
    },
  ],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select the speech-to-text provider",
      choices: speechToTextProviders,
    },
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select the provider transcription model",
      notes: [
        "Requires an explicit --provider",
        `Direct Groq models: ${groqSpeechToTextModels.join(", ")}`,
        `Known 9Router Groq models: ${knownNineRouterGroqSpeechToTextModels.join(", ")}`,
        `Known 9Router Deepgram models: ${knownNineRouterDeepgramSpeechToTextModels.join(", ")}`,
        "Other configured 9Router model IDs using groq/<model> or dg/<model> are also accepted",
      ],
    },
    {
      flags: ["--language"],
      valueName: "code",
      description: "Hint the spoken language using an ISO 639-1 code",
    },
    {
      flags: ["--timestamps"],
      valueName: "values",
      description: "Include comma-separated timestamp granularities",
      choices: speechTimestampGranularities,
      notes: [
        "Requires --format json",
        "With --trim-silence, timestamps reference the processed audio timeline",
        "Direct Groq: segment, word",
        "9Router groq/*: segment",
        "9Router dg/*: unsupported",
      ],
    },
    {
      flags: ["--trim-silence"],
      description: "Trim leading and trailing silence before transcription",
      notes: [
        "Uses FFmpeg and preserves silence between spoken sections",
        "Requested timestamps reference the processed audio timeline",
      ],
    },
    {
      flags: ["--format"],
      valueName: "format",
      description: "Choose transcript text or normalized JSON output",
      choices: transcriptionOutputFormats,
      defaultValue: "text",
    },
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write the transcript to a .txt or .json file",
    },
    {
      flags: ["--force"],
      description: "Overwrite an existing --out destination",
      notes: ["Requires --out"],
    },
  ],
  notes: [
    "Audio in a supported speech format is uploaded directly unless --trim-silence is used. Other media is converted to temporary WAV audio with FFmpeg.",
    "Temporary audio is removed after transcription. The speech-to-text service itself remains audio-only.",
    "Existing transcript files are preserved unless --force is used with --out.",
    "9Router models depend on models configured in the connected 9Router instance. Listed models are known examples, not a complete allowlist.",
  ],
  examples: [
    { command: "blip transcribe recording.mp3" },
    {
      command:
        "blip transcribe interview.mp4 --trim-silence --timestamps segment --format json --out transcript.json",
    },
    {
      command:
        "blip transcribe recording.wav --provider groq --model whisper-large-v3 --language id",
    },
    {
      command:
        "blip transcribe recording.wav --provider 9router --model groq/whisper-large-v3 --timestamps segment --format json",
    },
    {
      command:
        "blip transcribe recording.wav --provider 9router --model dg/nova-3 --language en",
    },
  ],
};
