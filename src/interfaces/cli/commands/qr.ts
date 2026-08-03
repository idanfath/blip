import { createBlip } from "@src/bootstrap.ts";
import type { GenerateQrRequest } from "@src/services/qr/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedQrCommand = GenerateQrRequest;

export async function runQr(args: readonly string[]): Promise<number> {
  const request = parseQrCommand(args);
  const result = await createBlip().qr.generate(request);

  if (result.output === "terminal") {
    process.stdout.write(
      result.text.endsWith("\n") ? result.text : `${result.text}\n`,
    );
    return 0;
  }

  console.log("QR code written");
  console.log(`  path: ${result.outputPath}`);
  return 0;
}

export function parseQrCommand(args: readonly string[]): ParsedQrCommand {
  const content = args[0];

  if (!content) {
    throw new CliUsageError("QR content is required");
  }

  let outputPath: string | undefined;
  let overwrite = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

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

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return {
    content,
    outputPath,
    overwrite,
  };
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
