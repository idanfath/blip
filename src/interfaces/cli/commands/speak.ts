import { extname, resolve } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import {
  textToSpeechFormats,
  textToSpeechProviders,
  validateDeepgramTextToSpeechModel,
  type DeepgramTextToSpeechModel,
  type TextToSpeechFormat,
  type TextToSpeechProvider,
  type TextToSpeechRequest,
} from "@src/services/text-to-speech/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedSpeakCommand = {
  text: string;
  provider?: TextToSpeechProvider;
  model?: DeepgramTextToSpeechModel;
  format?: TextToSpeechFormat;
  speed?: number;
  outputPath?: string;
  overwrite: boolean;
  play: boolean;
};

export async function runSpeak(args: readonly string[]): Promise<number> {
  const parsed = parseSpeakCommand(args);
  const config = createAppConfig();
  const blip = createBlip(config);
  const format = parsed.format ?? config.textToSpeech.defaultFormat;
  const outputPath = parsed.play
    ? parsed.outputPath
    : parsed.outputPath ??
      createDefaultSpeechOutputPath(config.textToSpeech.outputDir, format);
  const common = {
    text: parsed.text,
    format,
    speed: parsed.speed,
    outputPath,
    overwrite: parsed.overwrite,
  };
  const request: TextToSpeechRequest =
    parsed.provider === "deepgram"
      ? {
          ...common,
          provider: "deepgram",
          model: parsed.model,
        }
      : common;

  if (parsed.play) {
    const result = await blip.workflows.speakAndPlay.run(request);
    process.stdout.write(
      result.speech.outputPath ? `${result.speech.outputPath}\n` : "played\n",
    );
    return 0;
  }

  const result = await blip.textToSpeech.synthesize(request);

  if (!result.outputPath) {
    throw new Error("text-to-speech command did not produce an output file");
  }

  process.stdout.write(`${result.outputPath}\n`);
  return 0;
}

export function parseSpeakCommand(
  args: readonly string[],
): ParsedSpeakCommand {
  const text = args[0];

  if (!text || !text.trim()) {
    throw new CliUsageError("text-to-speech text is required");
  }

  let provider: TextToSpeechProvider | undefined;
  let rawModel: string | undefined;
  let format: TextToSpeechFormat | undefined;
  let speed: number | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  let play = false;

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

    if (option === "--format") {
      format = readFormat(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--speed") {
      speed = readSpeed(readOptionValue(args, ++index, option));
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

    if (option === "--play") {
      play = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (rawModel !== undefined && provider === undefined) {
    throw new CliUsageError("--model requires an explicit --provider");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  const outputFormat = outputPath
    ? readOutputPathFormat(outputPath)
    : undefined;

  if (format && outputFormat && format !== outputFormat) {
    throw new CliUsageError(
      `--format ${format} does not match output extension .${outputFormat}`,
    );
  }

  return {
    text: text.trim(),
    provider,
    model: rawModel === undefined ? undefined : readDeepgramModel(rawModel),
    format: format ?? outputFormat,
    speed,
    outputPath,
    overwrite,
    play,
  };
}

export function createDefaultSpeechOutputPath(
  outputDir: string,
  format: TextToSpeechFormat,
  now: number = Date.now(),
): string {
  return resolve(outputDir, `speech-${now}.${format}`);
}

function readProvider(value: string): TextToSpeechProvider {
  if (!(textToSpeechProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown text-to-speech provider: ${value}`);
  }

  return value as TextToSpeechProvider;
}

function readDeepgramModel(value: string): DeepgramTextToSpeechModel {
  try {
    return validateDeepgramTextToSpeechModel(value);
  } catch (error) {
    throw new CliUsageError(
      error instanceof Error
        ? error.message
        : "invalid Deepgram text-to-speech model",
    );
  }
}

function readFormat(value: string): TextToSpeechFormat {
  if (!(textToSpeechFormats as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown text-to-speech format: ${value}`);
  }

  return value as TextToSpeechFormat;
}

function readOutputPathFormat(value: string): TextToSpeechFormat {
  const extension = extname(value).slice(1).toLowerCase();

  if (!(textToSpeechFormats as readonly string[]).includes(extension)) {
    throw new CliUsageError(
      `text-to-speech output extension must be one of: ${textToSpeechFormats.join(", ")}`,
    );
  }

  return extension as TextToSpeechFormat;
}

function readSpeed(value: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0.7 || parsed > 1.5) {
    throw new CliUsageError("--speed must be between 0.7 and 1.5");
  }

  return parsed;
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
