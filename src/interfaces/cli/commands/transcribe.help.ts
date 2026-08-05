import {
  groqSpeechToTextModels,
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
        `Groq models: ${groqSpeechToTextModels.join(", ")}`,
        "9Router accepts a configured router model ID such as groq/whisper-large-v3",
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
        "9Router supports segment timestamps but not word timestamps",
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
  ],
};
