import { createBlip } from "@src/bootstrap.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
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
import type { TranscribeRequest } from "@src/workflows/transcribe.ts";
import { extname, resolve } from "node:path";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";
import {
  readSpeechChoice,
  requireOutputForOverwrite,
  requireProviderForModel,
} from "./speech-options.ts";

export const transcriptionOutputFormats = ["text", "json"] as const;
export type TranscriptionOutputFormat =
  (typeof transcriptionOutputFormats)[number];

type ParsedTranscribeCommandBase = {
  inputPath: string;
  language?: string;
  timestamps?: SpeechTimestampGranularity[];
  trimSilence: boolean;
  format: TranscriptionOutputFormat;
  outputPath?: string;
  overwrite: boolean;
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
  const outputPath = parsed.outputPath
    ? resolveTranscriptionOutputPath(parsed.outputPath, parsed.format)
    : undefined;
  const blip = createBlip();
  const common = {
    inputPath: parsed.inputPath,
    language: parsed.language,
    timestamps: parsed.timestamps,
    trimSilence: parsed.trimSilence,
  };
  const request: TranscribeRequest =
    parsed.provider === "groq"
      ? { ...common, provider: parsed.provider, model: parsed.model }
      : parsed.provider === "9router"
        ? { ...common, provider: parsed.provider, model: parsed.model }
        : common;
  const result = await blip.workflows.transcribe.run(request);

  const output = formatSpeechTranscriptionResult(result, parsed.format);

  if (!outputPath) {
    process.stdout.write(output);
    return 0;
  }

  await writeSpeechTranscriptionOutput(outputPath, output, parsed.overwrite);
  process.stdout.write(`${outputPath}\n`);
  return 0;
}

export function parseTranscribeCommand(
  args: readonly string[],
): ParsedTranscribeCommand {
  const inputPath = args[0];

  if (!inputPath) {
    throw new CliUsageError("transcription media path is required");
  }

  const {
    provider,
    rawModel,
    language,
    timestamps,
    trimSilence,
    format,
    outputPath,
    overwrite,
  } = readTranscribeOptions(args);

  requireProviderForModel(rawModel, provider);

  if (timestamps !== undefined && format !== "json") {
    throw new CliUsageError("--timestamps requires --format json");
  }

  requireOutputForOverwrite(overwrite, outputPath);

  const common = {
    inputPath,
    language,
    timestamps,
    trimSilence,
    format,
    outputPath,
    overwrite,
  };

  if (provider === "groq") {
    return {
      ...common,
      provider,
      model:
        rawModel === undefined
          ? undefined
          : readSpeechChoice(
              rawModel,
              groqSpeechToTextModels,
              "Groq speech-to-text model",
            ),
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

function readTranscribeOptions(args: readonly string[]) {
  let provider: SpeechToTextProvider | undefined;
  let rawModel: string | undefined;
  let language: string | undefined;
  let timestamps: SpeechTimestampGranularity[] | undefined;
  let trimSilence = false;
  let format: TranscriptionOutputFormat = "text";
  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    switch (option) {
      case "--provider":
        provider = readSpeechChoice(
          readOptionValue(args, ++index, option),
          speechToTextProviders,
          "speech-to-text provider",
        );
        break;
      case "--model":
        rawModel = readOptionValue(args, ++index, option);
        break;
      case "--language":
        language = readOptionValue(args, ++index, option).trim();
        break;
      case "--timestamps":
        timestamps = readTimestamps(readOptionValue(args, ++index, option));
        break;
      case "--trim-silence":
        trimSilence = true;
        break;
      case "--format":
        format = readSpeechChoice(
          readOptionValue(args, ++index, option),
          transcriptionOutputFormats,
          "transcription output format",
        );
        break;
      case "--out":
        outputPath = readOptionValue(args, ++index, option);
        break;
      case "--force":
        overwrite = true;
        break;
      default:
        throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  return {
    provider,
    rawModel,
    language,
    timestamps,
    trimSilence,
    format,
    outputPath,
    overwrite,
  };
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

export function resolveTranscriptionOutputPath(
  value: string,
  format: TranscriptionOutputFormat,
): string {
  const outputPath = resolve(value.trim());
  const expectedExtension = format === "json" ? ".json" : ".txt";

  if (extname(outputPath).toLowerCase() !== expectedExtension) {
    throw new CliUsageError(
      `--out must use ${expectedExtension} for ${format} output`,
    );
  }

  return outputPath;
}

export async function writeSpeechTranscriptionOutput(
  outputPath: string,
  output: string,
  overwrite: boolean,
): Promise<void> {
  try {
    await writeOutputFile(outputPath, output, { overwrite });
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(
        `transcription output file already exists: ${outputPath}`,
      );
    }
    throw error;
  }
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

  const granularities = values.map((item) =>
    readSpeechChoice(
      item,
      speechTimestampGranularities,
      "timestamp granularity",
    ),
  );
  return [...new Set(granularities)];
}
