import { createBlip } from "@src/bootstrap.ts";
import type {
  DownloadProvider,
  DownloadRequest,
} from "@src/services/media-downloader/index.ts";

import { CliUsageError } from "../errors.ts";

export async function runDownload(args: readonly string[]): Promise<number> {
  const request = parseDownloadRequest(args);
  const result = await createBlip().mediaDownloader.download(request);

  console.log("download complete");
  console.log(`  provider: ${result.provider}`);
  console.log(`  directory: ${result.outputDir}`);

  if (result.provider === "aria2c") {
    if (result.outputPath) {
      console.log(`  file: ${result.outputPath}`);
    }
  } else {
    for (const outputPath of result.outputPaths) {
      console.log(`  file: ${outputPath}`);
    }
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

  let provider: DownloadProvider = "auto";
  let outputDir: string | undefined;
  let fileName: string | undefined;
  let outputTemplate: string | undefined;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--dir") {
      outputDir = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--out") {
      fileName = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--template") {
      outputTemplate = readOptionValue(args, ++index, option);
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (provider === "auto") {
    if (fileName || outputTemplate) {
      throw new CliUsageError(
        "auto provider does not accept --out or --template; choose an explicit provider",
      );
    }

    return { url, outputDir, provider };
  }

  if (provider === "aria2c") {
    if (outputTemplate) {
      throw new CliUsageError("--template requires --provider yt-dlp");
    }

    return { url, outputDir, provider, fileName };
  }

  if (fileName) {
    throw new CliUsageError("--out requires --provider aria2c");
  }

  return { url, outputDir, provider, outputTemplate };
}

function readProvider(value: string): DownloadProvider {
  if (value === "auto" || value === "aria2c" || value === "yt-dlp") {
    return value;
  }

  throw new CliUsageError(`unknown provider: ${value}`);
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
