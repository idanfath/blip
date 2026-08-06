import { stat } from "node:fs/promises";
import { basename } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import {
  groqSpeechToTextModels,
  readNineRouterSpeechToTextRoute,
  speechTimestampGranularities,
  speechToTextProviders,
  validateNineRouterSpeechToTextModel,
  type GroqSpeechToTextModel,
  type SpeechTimestampGranularity,
  type SpeechToTextProvider,
  type SpeechTranscriptionResult,
} from "@src/services/speech-to-text/index.ts";

import { CliUsageError } from "../errors.ts";

export const transcriptionOutputFormats = ["text", "json"] as const;
export type TranscriptionOutputFormat =
  (typeof transcriptionOutputFormats)[number];

type ParsedTranscribeCommandBase = {
  inputPath: string;
  language?: string;
  timestamps?: SpeechTimestampGranularity[];
  format: TranscriptionOutputFormat;
};

export type ParsedTranscribeCommand =
  | (ParsedTranscribeCommandBase & {
      provider?: undefined;
      model?: undefined;
    })
  | (ParsedTranscribeCommandBase & {
      provider: "groq";
      model?: GroqSpeechToTextModel;
    })
  | (ParsedTranscribeCommandBase & {
      provider: "9router";
      model?: string;
    });

export async function runTranscribe(args: readonly string[]): Promise<number> {
  const parsed = parseTranscribeCommand(args);
  const input = await readAudioFile(parsed.inputPath);

  if (!input.isFile()) {
    throw new Error(
      `transcription input must be a regular audio file: ${parsed.inputPath}`,
    );
  }

  const blip = createBlip();
  const common = {
    audio: {
      content: Bun.file(parsed.inputPath),
      fileName: basename(parsed.inputPath),
    },
    language: parsed.language,
    timestamps: parsed.timestamps,
  };
  const result =
    parsed.provider === "groq"
      ? await blip.speechToText.transcribe({
          ...common,
          provider: "groq",
          model: parsed.model,
        })
      : parsed.provider === "9router"
        ? await blip.speechToText.transcribe({
            ...common,
            provider: "9router",
            model: parsed.model,
          })
        : await blip.speechToText.transcribe(common);

  process.stdout.write(formatSpeechTranscriptionResult(result, parsed.format));
  return 0;
}

export function parseTranscribeCommand(
  args: readonly string[],
): ParsedTranscribeCommand {
  const inputPath = args[0];

  if (!inputPath) {
    throw new CliUsageError("transcription audio path is required");
  }

  let provider: SpeechToTextProvider | undefined;
  let rawModel: string | undefined;
  let language: string | undefined;
  let timestamps: SpeechTimestampGranularity[] | undefined;
  let format: TranscriptionOutputFormat = "text";

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--model") {
      rawModel = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--language") {
      language = readOptionValue(args, ++index, option).trim();
      continue;
    }

    if (option === "--timestamps") {
      timestamps = readTimestamps(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--format") {
      format = readOutputFormat(readOptionValue(args, ++index, option));
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (rawModel !== undefined && provider === undefined) {
    throw new CliUsageError("--model requires an explicit --provider");
  }

  if (timestamps !== undefined && format !== "json") {
    throw new CliUsageError("--timestamps requires --format json");
  }

  const common = {
    inputPath,
    language,
    timestamps,
    format,
  };

  if (provider === "groq") {
    return {
      ...common,
      provider,
      model: rawModel === undefined ? undefined : readGroqModel(rawModel),
    };
  }

  if (provider === "9router") {
    const model =
      rawModel === undefined ? undefined : readNineRouterModel(rawModel);

    if (model !== undefined) {
      const route = readNineRouterSpeechToTextRoute(model);

      if (route === "groq" && timestamps?.includes("word")) {
        throw new CliUsageError(
          "9router groq speech-to-text does not support word timestamps",
        );
      }

      if (route === "dg" && timestamps !== undefined) {
        throw new CliUsageError(
          "9router deepgram speech-to-text does not support timestamps",
        );
      }
    }

    return { ...common, provider, model };
  }

  return { ...common, provider: undefined, model: undefined };
}

export function formatSpeechTranscriptionResult(
  result: SpeechTranscriptionResult,
  format: TranscriptionOutputFormat,
): string {
  if (format === "json") {
    return `${JSON.stringify(result, null, 2)}\n`;
  }

  return result.text.endsWith("\n") ? result.text : `${result.text}\n`;
}

async function readAudioFile(inputPath: string) {
  try {
    return await stat(inputPath);
  } catch {
    throw new Error(`transcription audio file was not found: ${inputPath}`);
  }
}

function readProvider(value: string): SpeechToTextProvider {
  if (!(speechToTextProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown speech-to-text provider: ${value}`);
  }

  return value as SpeechToTextProvider;
}

function readGroqModel(value: string): GroqSpeechToTextModel {
  if (!(groqSpeechToTextModels as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown Groq speech-to-text model: ${value}`);
  }

  return value as GroqSpeechToTextModel;
}

function readNineRouterModel(value: string): string {
  try {
    return validateNineRouterSpeechToTextModel(value);
  } catch (error) {
    throw new CliUsageError(
      error instanceof Error
        ? error.message
        : "invalid 9Router speech-to-text model",
    );
  }
}

function readTimestamps(value: string): SpeechTimestampGranularity[] {
  const values = value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (values.length === 0) {
    throw new CliUsageError("--timestamps requires at least one value");
  }

  const result: SpeechTimestampGranularity[] = [];

  for (const item of values) {
    if (!(speechTimestampGranularities as readonly string[]).includes(item)) {
      throw new CliUsageError(`unknown timestamp granularity: ${item}`);
    }

    const value = item as SpeechTimestampGranularity;

    if (!result.includes(value)) {
      result.push(value);
    }
  }

  return result;
}

function readOutputFormat(value: string): TranscriptionOutputFormat {
  if (!(transcriptionOutputFormats as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown transcription output format: ${value}`);
  }

  return value as TranscriptionOutputFormat;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
