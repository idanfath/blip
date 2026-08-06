import {
  knownDeepgramAuraTextToSpeechModels,
  knownDeepgramFluxTextToSpeechModels,
  textToSpeechFormats,
  textToSpeechProviders,
} from "@src/services/text-to-speech/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

export const speakHelp: CliCommandSpec = {
  name: "speak",
  summary: "Synthesize speech from text",
  usage: ["blip speak <text> [options]"],
  arguments: [
    {
      name: "text",
      description: "Text to synthesize",
    },
  ],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select the text-to-speech provider",
      choices: textToSpeechProviders,
    },
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select the Deepgram voice model",
      notes: [
        "Requires an explicit --provider",
        `Known Aura models: ${knownDeepgramAuraTextToSpeechModels.join(", ")}`,
        `Known Flux models: ${knownDeepgramFluxTextToSpeechModels.join(", ")}`,
        "Other valid Deepgram Aura and Flux model IDs are accepted",
      ],
    },
    {
      flags: ["--format"],
      valueName: "format",
      description: "Choose the saved audio format",
      choices: textToSpeechFormats,
      defaultValue: "mp3",
    },
    {
      flags: ["--speed"],
      valueName: "value",
      description: "Set Aura speaking speed from 0.7 to 1.5",
      notes: ["Flux batch synthesis does not support speed control"],
    },
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write audio to an explicit output path",
      notes: [
        "Without --out, non-playback synthesis writes to the configured TTS output directory",
        "The extension selects the format when --format is omitted",
      ],
    },
    {
      flags: ["--force"],
      description: "Replace an existing explicit output file",
      notes: ["Requires --out"],
    },
    {
      flags: ["--play"],
      description: "Play the synthesized audio with ffplay",
      notes: [
        "Without --out, playback uses a temporary file and leaves no saved audio",
      ],
    },
  ],
  examples: [
    { command: 'blip speak "Hello from Blip"' },
    {
      command:
        'blip speak "Hello" --provider deepgram --model aura-2-thalia-en --speed 0.9',
    },
    {
      command:
        'blip speak "Appointment confirmed" --provider deepgram --model flux-haley-en --format wav --out appointment.wav',
    },
    { command: 'blip speak "Play this now" --play' },
    { command: 'blip speak "Save and play" --out speech.mp3 --play' },
  ],
};
