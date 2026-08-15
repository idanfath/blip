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
import { extname, resolve } from "node:path";

import { CliUsageError } from "../errors.ts";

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
  const result =
    parsed.provider === "groq"
      ? await blip.workflows.transcribe.run({
          ...common,
          provider: "groq",
          model: parsed.model,
        })
      : parsed.provider === "9router"
        ? await blip.workflows.transcribe.run({
            ...common,
            provider: "9router",
            model: parsed.model,
          })
        : await blip.workflows.transcribe.run(common);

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

    if (option === "--trim-silence") {
      trimSilence = true;
      continue;
    }

    if (option === "--format") {
      format = readOutputFormat(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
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

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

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
