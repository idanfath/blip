import { createBlip } from "@src/bootstrap.ts";
import {
  downloadProviders,
  instaloaderMetadataFields,
  tikwmVideoQualities,
  ytDlpMetadataFields,
  type BtchMetadataRequest,
  type DownloadProvider,
  type DownloadRequest,
  type InstaloaderMetadataField,
  type InstaloaderMetadataRequest,
  type MediaItemRange,
  type TikwmMetadataRequest,
  type TikwmVideoQuality,
  type YtDlpMetadataField,
  type YtDlpMetadataRequest,
} from "@src/services/media-downloader/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedDownloadCommand =
  | {
      action: "download";
      request: DownloadRequest;
    }
  | {
      action: "metadata";
      provider: "yt-dlp";
      request: YtDlpMetadataRequest;
    }
  | {
      action: "metadata";
      provider: "instaloader";
      request: InstaloaderMetadataRequest;
    }
  | {
      action: "metadata";
      provider: "btch";
      request: BtchMetadataRequest;
    }
  | {
      action: "metadata";
      provider: "tikwm";
      request: TikwmMetadataRequest;
    };

export async function runDownload(args: readonly string[]): Promise<number> {
  const command = parseDownloadCommand(args);
  const mediaDownloader = createBlip().mediaDownloader;

  if (command.action === "metadata") {
    if (command.provider === "yt-dlp") {
      const result = await mediaDownloader.ytDlp.getMetadata(command.request);
      printMetadataResult(result);
      return 0;
    }

    if (command.provider === "instaloader") {
      const result = await mediaDownloader.instaloader.getMetadata(
        command.request,
      );
      printMetadataResult(result);
      return 0;
    }

    const result =
      command.provider === "tikwm"
        ? await mediaDownloader.tikwm.getMetadata(command.request)
        : await mediaDownloader.btch.getMetadata(command.request);
    printMetadataResult(result);
    return 0;
  }

  const result = await mediaDownloader.download(command.request);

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

    if (result.metadataFileWritten) {
      console.log("  metadata file: written alongside media");
    }

    if (result.metadata) {
      console.log("metadata:");
      console.log(JSON.stringify(result.metadata, null, 2));
    }
  }

  console.log(`  duration: ${result.durationMs}ms`);
  return 0;
}

function printMetadataResult(result: {
  provider: "yt-dlp" | "instaloader" | "btch" | "tikwm";
  metadata: unknown;
  outputPath?: string;
  durationMs: number;
}): void {
  if (!result.outputPath) {
    console.log(JSON.stringify(result.metadata, null, 2));
    return;
  }

  console.log("metadata saved");
  console.log(`  provider: ${result.provider}`);
  console.log(`  file: ${result.outputPath}`);
  console.log(`  duration: ${result.durationMs}ms`);
}

export function parseDownloadCommand(
  args: readonly string[],
): ParsedDownloadCommand {
  const url = args[0];

  if (!url) {
    throw new CliUsageError("download URL is required");
  }

  let provider: DownloadProvider = "auto";
  let outputDir: string | undefined;
  let itemSelection: MediaItemRange[] | undefined;
  let itemExclusion: MediaItemRange[] | undefined;
  let fileName: string | undefined;
  let outputTemplate: string | undefined;
  let maxResolution: number | undefined;
  let writeMetadata = false;
  let metadataOnly = false;
  let metadataFieldNames: string[] | undefined;
  let includeComments = false;
  let commentLimit: number | undefined;
  let cookiesFile: string | undefined;
  let username: string | undefined;
  let sessionFile: string | undefined;
  let videoQuality: TikwmVideoQuality | undefined;
  let downloadMusic = false;
  let musicOnly = false;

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

    if (option === "--items") {
      itemSelection = readMediaItemSelection(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--exclude-items") {
      itemExclusion = readMediaItemSelection(
        readOptionValue(args, ++index, option),
        option,
      );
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

    if (option === "--resolution") {
      maxResolution = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--with-metadata") {
      writeMetadata = true;
      continue;
    }

    if (option === "--metadata-only") {
      metadataOnly = true;
      continue;
    }

    if (option === "--meta") {
      metadataFieldNames = readMetadataFieldNames(
        readOptionValue(args, ++index, option),
      );
      continue;
    }

    if (option === "--comments") {
      includeComments = true;
      continue;
    }

    if (option === "--comment-limit") {
      commentLimit = readPositiveInteger(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--cookies-file") {
      cookiesFile = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--username") {
      username = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--session-file") {
      sessionFile = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--quality") {
      videoQuality = readTikwmVideoQuality(
        readOptionValue(args, ++index, option),
      );
      continue;
    }

    if (option === "--music") {
      downloadMusic = true;
      continue;
    }

    if (option === "--music-only") {
      musicOnly = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (writeMetadata && metadataOnly) {
    throw new CliUsageError(
      "--with-metadata and --metadata-only cannot be used together",
    );
  }

  if (downloadMusic && musicOnly) {
    throw new CliUsageError("--music and --music-only cannot be used together");
  }

  if (metadataOnly && (downloadMusic || musicOnly || videoQuality)) {
    throw new CliUsageError(
      "--metadata-only does not accept --quality, --music, or --music-only",
    );
  }

  if (musicOnly && videoQuality) {
    throw new CliUsageError("--quality cannot be used with --music-only");
  }

  const hasItemFilter =
    itemSelection !== undefined || itemExclusion !== undefined;

  if (hasItemFilter && metadataOnly) {
    throw new CliUsageError(
      "--items and --exclude-items cannot be used with --metadata-only",
    );
  }

  if (
    hasItemFilter &&
    provider !== "auto" &&
    provider !== "instaloader" &&
    provider !== "btch" &&
    provider !== "tikwm"
  ) {
    throw new CliUsageError(
      "--items and --exclude-items are supported only by Instagram, Threads, and TikTok photo downloads",
    );
  }

  const itemOptions = {
    ...(itemSelection ? { itemSelection } : {}),
    ...(itemExclusion ? { itemExclusion } : {}),
  };

  if (hasItemFilter && musicOnly) {
    throw new CliUsageError(
      "--items and --exclude-items cannot be used with --music-only",
    );
  }

  if (commentLimit !== undefined && !includeComments) {
    throw new CliUsageError("--comment-limit requires --comments");
  }

  const hasMetadataOptions =
    metadataFieldNames !== undefined ||
    includeComments ||
    commentLimit !== undefined;

  if (hasMetadataOptions && !writeMetadata && !metadataOnly) {
    throw new CliUsageError(
      "--meta, --comments, and --comment-limit require --with-metadata or --metadata-only",
    );
  }

  if (Boolean(username) !== Boolean(sessionFile)) {
    throw new CliUsageError(
      "--username and --session-file must be used together",
    );
  }

  if (provider === "auto") {
    if (
      fileName ||
      outputTemplate ||
      maxResolution !== undefined ||
      writeMetadata ||
      metadataOnly ||
      hasMetadataOptions ||
      cookiesFile ||
      username ||
      sessionFile ||
      videoQuality ||
      downloadMusic ||
      musicOnly
    ) {
      throw new CliUsageError(
        "provider-specific options require an explicit provider",
      );
    }

    return {
      action: "download",
      request: {
        url,
        outputDir,
        provider,
        ...itemOptions,
      },
    };
  }

  if (provider === "aria2c") {
    if (
      outputTemplate ||
      maxResolution !== undefined ||
      writeMetadata ||
      metadataOnly ||
      hasMetadataOptions ||
      cookiesFile ||
      username ||
      sessionFile ||
      videoQuality ||
      downloadMusic ||
      musicOnly
    ) {
      throw new CliUsageError(
        "metadata and provider options are not supported by aria2c",
      );
    }

    return {
      action: "download",
      request: { url, outputDir, provider, fileName },
    };
  }

  if (fileName) {
    throw new CliUsageError("--out requires --provider aria2c");
  }

  if (provider === "yt-dlp") {
    if (videoQuality || downloadMusic || musicOnly) {
      throw new CliUsageError("TikWM options require --provider tikwm");
    }
    if (username || sessionFile) {
      throw new CliUsageError(
        "--username and --session-file require --provider instaloader",
      );
    }

    const metadataFields = metadataFieldNames
      ? readYtDlpMetadataFields(metadataFieldNames)
      : undefined;

    if (metadataFields?.includes("comments") && !includeComments) {
      throw new CliUsageError(
        "the comments metadata field requires --comments",
      );
    }

    if (metadataOnly) {
      if (outputTemplate || maxResolution !== undefined) {
        throw new CliUsageError(
          "--metadata-only does not accept --template or --resolution",
        );
      }

      return {
        action: "metadata",
        provider,
        request: {
          url,
          outputDir,
          metadataFields,
          includeComments,
          commentLimit,
          cookiesFile,
        },
      };
    }

    return {
      action: "download",
      request: {
        url,
        outputDir,
        provider,
        outputTemplate,
        maxResolution,
        writeMetadata,
        metadataFields,
        includeComments,
        commentLimit,
        cookiesFile,
      },
    };
  }

  if (
    outputTemplate ||
    maxResolution !== undefined ||
    includeComments ||
    commentLimit !== undefined ||
    cookiesFile
  ) {
    throw new CliUsageError("yt-dlp options require --provider yt-dlp");
  }

  if (provider === "btch") {
    if (videoQuality || downloadMusic || musicOnly) {
      throw new CliUsageError("TikWM options require --provider tikwm");
    }
    if (metadataFieldNames !== undefined) {
      throw new CliUsageError("--meta is not supported by BTCH");
    }
    if (username || sessionFile) {
      throw new CliUsageError(
        "--username and --session-file require --provider instaloader",
      );
    }
    if (metadataOnly) {
      return {
        action: "metadata",
        provider,
        request: { url, outputDir },
      };
    }
    return {
      action: "download",
      request: {
        url,
        outputDir,
        provider,
        writeMetadata,
        ...itemOptions,
      },
    };
  }

  if (provider === "tikwm") {
    if (metadataFieldNames !== undefined) {
      throw new CliUsageError("--meta is not supported by TikWM");
    }
    if (username || sessionFile) {
      throw new CliUsageError(
        "--username and --session-file require --provider instaloader",
      );
    }
    if (metadataOnly) {
      return {
        action: "metadata",
        provider,
        request: { url, outputDir },
      };
    }
    return {
      action: "download",
      request: {
        url,
        outputDir,
        provider,
        videoQuality,
        writeMetadata,
        downloadMusic,
        musicOnly,
        ...itemOptions,
      },
    };
  }

  if (videoQuality || downloadMusic || musicOnly) {
    throw new CliUsageError("TikWM options require --provider tikwm");
  }

  const metadataFields = metadataFieldNames
    ? readInstaloaderMetadataFields(metadataFieldNames)
    : undefined;

  if (metadataOnly) {
    return {
      action: "metadata",
      provider,
      request: {
        url,
        outputDir,
        metadataFields,
        username,
        sessionFile,
      },
    };
  }

  return {
    action: "download",
    request: {
      url,
      outputDir,
      provider,
      writeMetadata,
      metadataFields,
      username,
      sessionFile,
      ...itemOptions,
    },
  };
}

function readProvider(value: string): DownloadProvider {
  if ((downloadProviders as readonly string[]).includes(value)) {
    return value as DownloadProvider;
  }

  throw new CliUsageError(`unknown provider: ${value}`);
}

function readMetadataFieldNames(value: string): string[] {
  const values = [
    ...new Set(value.split(",").map((field) => field.trim())),
  ].filter(Boolean);

  if (values.length === 0) {
    throw new CliUsageError("--meta requires at least one metadata field");
  }

  return values;
}

function readYtDlpMetadataFields(
  values: readonly string[],
): YtDlpMetadataField[] {
  const fields: YtDlpMetadataField[] = [];

  for (const value of values) {
    if (!(ytDlpMetadataFields as readonly string[]).includes(value)) {
      throw new CliUsageError(`unknown yt-dlp metadata field: ${value}`);
    }

    fields.push(value as YtDlpMetadataField);
  }

  return fields;
}

function readInstaloaderMetadataFields(
  values: readonly string[],
): InstaloaderMetadataField[] {
  const fields: InstaloaderMetadataField[] = [];

  for (const value of values) {
    if (!(instaloaderMetadataFields as readonly string[]).includes(value)) {
      throw new CliUsageError(`unknown Instaloader metadata field: ${value}`);
    }

    fields.push(value as InstaloaderMetadataField);
  }

  return fields;
}

function readTikwmVideoQuality(value: string): TikwmVideoQuality {
  if ((tikwmVideoQualities as readonly string[]).includes(value)) {
    return value as TikwmVideoQuality;
  }

  throw new CliUsageError(
    `--quality must be one of: ${tikwmVideoQualities.join(", ")}`,
  );
}

function readMediaItemSelection(
  value: string,
  option: "--items" | "--exclude-items",
): MediaItemRange[] {
  const ranges = value.split(",").map((part) => {
    const match = /^([1-9]\d*)(?:-([1-9]\d*))?$/.exec(part.trim());
    if (!match) {
      throw new CliUsageError(
        `${option} must use positive item numbers or ranges like 1,3-5`,
      );
    }

    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      throw new CliUsageError(`${option} values must be safe integers`);
    }
    if (start > end) {
      throw new CliUsageError(`${option} ranges must be ascending`);
    }

    return { start, end };
  });

  return ranges;
}

function readPositiveInteger(value: string, option: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new CliUsageError(`${option} must be a positive integer`);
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
