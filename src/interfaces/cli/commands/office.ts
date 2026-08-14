import { createBlip } from "@src/bootstrap.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedOfficeCommand = {
  operation: "convert";
  inputPath: string;
  format: "pdf";
  outputPath?: string;
  overwrite: boolean;
};

export async function runOffice(args: readonly string[]): Promise<number> {
  const parsed = parseOfficeCommand(args);
  const result = await createBlip().documentProcessor.convertOfficeToPdf({
    inputPath: parsed.inputPath,
    outputPath: parsed.outputPath,
    overwrite: parsed.overwrite,
  });
  process.stdout.write(`${result.outputPath}\n`);
  return 0;
}

export function parseOfficeCommand(
  args: readonly string[],
): ParsedOfficeCommand {
  const operation = args[0];

  if (operation === undefined) {
    throw new CliUsageError("office operation is required: convert");
  }

  if (operation !== "convert") {
    throw new CliUsageError(`unknown office operation: ${operation}`);
  }

  const inputPath = args[1];
  if (!inputPath || inputPath.startsWith("--")) {
    throw new CliUsageError("office convert requires an input file");
  }

  let format: "pdf" | undefined;
  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 2; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--to") {
      const value = readOptionValue(args, ++index, option);
      if (value !== "pdf") {
        throw new CliUsageError("--to must be: pdf");
      }
      format = value;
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

    throw new CliUsageError(`unknown office option: ${option}`);
  }

  if (!format) {
    throw new CliUsageError("office convert requires --to pdf");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return { operation, inputPath, format, outputPath, overwrite };
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (value === undefined || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
