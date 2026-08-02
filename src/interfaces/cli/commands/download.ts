import { createBlip } from "@src/bootstrap.ts";
import type { DownloadRequest } from "@src/services/media-downloader/index.ts";

import { CliUsageError } from "../errors.ts";

export async function runDownload(args: readonly string[]): Promise<number> {
  const request = parseDownloadRequest(args);
  const result = await createBlip().mediaDownloader.aria2c.download(request);

  console.log("download complete");
  console.log(`  provider: ${result.provider}`);
  console.log(`  directory: ${result.outputDir}`);

  if (result.outputPath) {
    console.log(`  file: ${result.outputPath}`);
  }

  console.log(`  duration: ${result.durationMs}ms`);
  return 0;
}

export function parseDownloadRequest(
  args: readonly string[],
): DownloadRequest {
  const url = args[0];

  if (!url) {
    throw new CliUsageError("download URL is required");
  }

  const request: DownloadRequest = { url };

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--dir") {
      request.outputDir = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--out") {
      request.fileName = readOptionValue(args, ++index, option);
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  return request;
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
