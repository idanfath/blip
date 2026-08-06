import { createBlip } from "@src/bootstrap.ts";
import type {
  TranslationRequest,
  TranslationResult,
} from "@src/services/translation/index.ts";
import {
  normalizeTranslationLanguage,
  validateTranslationText,
} from "@src/services/translation/validation.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedTranslateCommand = TranslationRequest & { json: boolean };

export async function runTranslate(args: readonly string[]): Promise<number> {
  const { json, ...request } = parseTranslateCommand(args);
  const result = await createBlip().translation.translate(request);

  process.stdout.write(
    json ? formatTranslationJson(result) : `${result.translatedText}\n`,
  );
  return 0;
}

export function parseTranslateCommand(
  args: readonly string[],
): ParsedTranslateCommand {
  const text = args[0];

  if (text === undefined) {
    throw new CliUsageError("translation text is required");
  }

  try {
    validateTranslationText(text);
  } catch (error) {
    throw new CliUsageError((error as Error).message);
  }

  let sourceLanguage: string | undefined;
  let targetLanguage: string | undefined;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--from") {
      sourceLanguage = readLanguage(
        readOptionValue(args, ++index, option),
        "source language",
        true,
      );
      continue;
    }

    if (option === "--to") {
      targetLanguage = readLanguage(
        readOptionValue(args, ++index, option),
        "target language",
        false,
      );
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (targetLanguage === undefined) {
    throw new CliUsageError("--to is required");
  }

  return {
    text,
    sourceLanguage,
    targetLanguage,
    json,
  };
}

export function formatTranslationJson(result: TranslationResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

function readLanguage(
  value: string,
  label: string,
  allowAuto: boolean,
): string {
  try {
    return normalizeTranslationLanguage(value, label, allowAuto);
  } catch (error) {
    throw new CliUsageError((error as Error).message);
  }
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
