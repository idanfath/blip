import { CliUsageError } from "../errors.ts";

export type ParsedDestination = {
  outputPath?: string;
  overwrite: boolean;
  replace: boolean;
};

export function validateDestination({
  outputPath,
  overwrite,
  replace,
}: ParsedDestination): void {
  if (outputPath !== undefined && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }
}

export function readChoice<T extends string>(
  value: string,
  option: string,
  choices: readonly T[],
): T {
  const choice = choices.find((candidate) => candidate === value);
  if (choice === undefined) {
    throw new CliUsageError(`${option} must be one of: ${choices.join(", ")}`);
  }
  return choice;
}

export function parseInspection(inputPath: string, args: readonly string[]) {
  let json = false;
  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    if (option !== "--json") {
      throw new CliUsageError(`unknown option: ${option}`);
    }
    json = true;
  }
  return { operation: "inspect" as const, inputPath, json };
}
