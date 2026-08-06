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
  summary: "Transcribe a local audio file",
  usage: ["blip transcribe <audio-path> [options]"],
  arguments: [
    {
      name: "audio-path",
      description: "Path to a supported local audio file",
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
        "Direct Groq: segment, word",
        "9Router groq/*: segment",
        "9Router dg/*: unsupported",
      ],
    },
    {
      flags: ["--format"],
      valueName: "format",
      description: "Choose transcript text or normalized JSON output",
      choices: transcriptionOutputFormats,
      defaultValue: "text",
    },
  ],
  notes: [
    "The speech-to-text service accepts audio only; downloading and media conversion belong to separate workflows.",
    "9Router models depend on models configured in the connected 9Router instance. Listed models are known examples, not a complete allowlist.",
  ],
  examples: [
    { command: "blip transcribe recording.mp3" },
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
