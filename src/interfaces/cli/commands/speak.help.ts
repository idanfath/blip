import {
  knownDeepgramAuraTextToSpeechModels,
  knownDeepgramFluxTextToSpeechModels,
  knownNineRouterEdgeTextToSpeechModels,
  knownNineRouterGoogleTextToSpeechModels,
  knownNineRouterInworldTextToSpeechModels,
  textToSpeechFormats,
  textToSpeechProviders,
} from "@src/services/text-to-speech/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

export const speakHelp: CliCommandSpec = {
  name: "speak",
  summary: "Synthesize speech from text",
  usage: [
    "blip speak <text> [options]",
    "blip speak --list-models --provider <provider> [options]",
  ],
  arguments: [
    {
      name: "text",
      description: "Text to synthesize; omit when using --list-models",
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
      flags: ["--list-models"],
      description: "List available text-to-speech models and voices",
      notes: ["Requires --provider and does not accept synthesis text"],
    },
    {
      flags: ["--route"],
      valueName: "route",
      description: "Filter model listing by provider route",
      notes: [
        "Deepgram routes: aura, flux",
        "9Router routes: edge-tts, google-tts, inworld",
        "Requires --list-models",
      ],
    },
    {
      flags: ["--language"],
      valueName: "name-or-code",
      description: "Filter model listing by language name, code, or locale",
      notes: ["Requires --list-models"],
    },
    {
      flags: ["--fresh"],
      description: "Bypass the model cache and refresh the stored catalog",
      notes: ["Requires --list-models"],
    },
    {
      flags: ["--json"],
      description: "Print model listing as JSON",
      notes: ["Requires --list-models"],
    },
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select a provider model, language, or voice route",
      notes: [
        "Requires an explicit --provider",
        `Known Deepgram Aura models: ${knownDeepgramAuraTextToSpeechModels.join(", ")}`,
        `Known Deepgram Flux models: ${knownDeepgramFluxTextToSpeechModels.join(", ")}`,
        `9Router Edge examples: ${knownNineRouterEdgeTextToSpeechModels.join(", ")}`,
        `9Router Google examples: ${knownNineRouterGoogleTextToSpeechModels.join(", ")}`,
        `9Router Inworld models: ${knownNineRouterInworldTextToSpeechModels.join(", ")}`,
        "9Router routes use edge-tts/<voice-id>, google-tts/<language-code>, or inworld/<model-id>/<voice-id>",
      ],
    },
    {
      flags: ["--format"],
      valueName: "format",
      description: "Choose the saved audio format",
      choices: textToSpeechFormats,
      defaultValue: "mp3",
      notes: ["9Router routes support MP3 only"],
    },
    {
      flags: ["--speed"],
      valueName: "value",
      description: "Set Deepgram Aura speaking speed from 0.7 to 1.5",
      notes: [
        "Deepgram Flux batch and 9Router routes do not support speed control",
      ],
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
    { command: "blip speak --list-models --provider deepgram" },
    {
      command:
        "blip speak --list-models --provider 9router --route edge-tts --language id",
    },
    {
      command:
        "blip speak --list-models --provider 9router --route google-tts --json",
    },
    { command: 'blip speak "Hello from Blip"' },
    {
      command:
        'blip speak "Hello" --provider deepgram --model aura-2-thalia-en --speed 0.9',
    },
    {
      command:
        'blip speak "Halo dunia" --provider 9router --model edge-tts/id-ID-GadisNeural',
    },
    {
      command:
        'blip speak "Selamat datang" --provider 9router --model google-tts/id',
    },
    {
      command:
        'blip speak "Welcome" --provider 9router --model inworld/inworld-tts-1.5-mini/Shaun --play',
    },
    { command: 'blip speak "Play this now" --play' },
    { command: 'blip speak "Save and play" --out speech.mp3 --play' },
  ],
};
