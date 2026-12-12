import { CliUsageError } from "../errors.ts";

export function readSpeechChoice<T extends string>(
  value: string,
  choices: readonly T[],
  label: string,
): T {
  if (!(choices as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown ${label}: ${value}`);
  }

  return value as T;
}

export function requireProviderForModel(
  model: string | undefined,
  provider: string | undefined,
): void {
  if (model !== undefined && provider === undefined) {
    throw new CliUsageError("--model requires an explicit --provider");
  }
}

export function requireOutputForOverwrite(
  overwrite: boolean,
  outputPath: string | undefined,
): void {
  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }
}
