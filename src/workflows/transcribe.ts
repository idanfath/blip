import type { Stats } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

import type { MediaProcessorService } from "@src/services/media-processor/index.ts";
import {
  speechAudioExtensions,
  type AutomaticSpeechTranscriptionRequest,
  type GroqSpeechTranscriptionRequest,
  type NineRouterSpeechTranscriptionRequest,
  type SpeechAudioInput,
  type SpeechToTextService,
  type SpeechTranscriptionResult,
} from "@src/services/speech-to-text/index.ts";

type MediaInput = {
  inputPath: string;
  trimSilence?: boolean;
};

export type TranscribeRequest =
  | (Omit<AutomaticSpeechTranscriptionRequest, "audio"> & MediaInput)
  | (Omit<GroqSpeechTranscriptionRequest, "audio"> & MediaInput)
  | (Omit<NineRouterSpeechTranscriptionRequest, "audio"> & MediaInput);

type MediaProcessorCapability = Pick<MediaProcessorService, "convertMedia">;
type SpeechToTextCapability = Pick<SpeechToTextService, "transcribe">;

export class TranscribeWorkflow {
  constructor(
    private readonly mediaProcessor: MediaProcessorCapability,
    private readonly speechToText: SpeechToTextCapability,
  ) {}

  async run(request: TranscribeRequest): Promise<SpeechTranscriptionResult> {
    const inputPath = await validateInputPath(request.inputPath);
    const canUseInputDirectly =
      request.trimSilence !== true &&
      (speechAudioExtensions as readonly string[]).includes(
        extname(inputPath).toLowerCase(),
      );

    if (canUseInputDirectly) {
      return this.transcribe(request, {
        content: Bun.file(inputPath),
        fileName: basename(inputPath),
      });
    }

    const directory = await mkdtemp(join(tmpdir(), "blip-transcribe-"));
    const outputPath = join(directory, "audio.wav");

    try {
      await this.mediaProcessor.convertMedia({
        inputPath,
        outputPath,
        format: "wav",
        trimSilence: request.trimSilence,
        signal: request.signal,
      });

      return await this.transcribe(request, {
        content: Bun.file(outputPath),
        fileName: "audio.wav",
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private transcribe(
    request: TranscribeRequest,
    audio: SpeechAudioInput,
  ): Promise<SpeechTranscriptionResult> {
    const common = {
      audio,
      language: request.language,
      timestamps: request.timestamps,
      signal: request.signal,
    };

    if (request.provider === "groq") {
      return this.speechToText.transcribe({
        ...common,
        provider: "groq",
        model: request.model,
      });
    }

    if (request.provider === "9router") {
      return this.speechToText.transcribe({
        ...common,
        provider: "9router",
        model: request.model,
      });
    }

    return this.speechToText.transcribe(common);
  }
}

async function validateInputPath(value: string): Promise<string> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("transcription media path must not be empty");
  }

  const inputPath = resolve(trimmed);
  let metadata: Stats;

  try {
    metadata = await stat(inputPath);
  } catch {
    throw new Error(`transcription media file was not found: ${inputPath}`);
  }

  if (!metadata.isFile()) {
    throw new Error(
      `transcription input must be a regular media file: ${inputPath}`,
    );
  }

  if (metadata.size === 0) {
    throw new Error("transcription media file is empty");
  }

  return inputPath;
}
