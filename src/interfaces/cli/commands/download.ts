import { createBlip } from "@src/bootstrap.ts";
import {
  downloadProviders,
  instaloaderMetadataFields,
  tikwmVideoQualities,
  ytDlpMetadataFields,
  type BaseDownloadRequest,
  type BtchMetadataRequest,
  type DownloadProvider,
  type DownloadRequest,
  type InstaloaderMetadataRequest,
  type MediaItemRange,
  type MediaItemSelectionOptions,
  type TikwmMetadataRequest,
  type TikwmVideoQuality,
  type YtDlpMetadataRequest,
} from "@src/services/media-downloader/index.ts";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";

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

type DownloadOptions = {
  target: BaseDownloadRequest;
  provider: DownloadProvider;
  items: MediaItemSelectionOptions;
  fileName?: string;
  outputTemplate?: string;
  maxResolution?: number;
  writeMetadata: boolean;
  metadataOnly: boolean;
  metadataFieldNames?: string[];
  includeComments: boolean;
  commentLimit?: number;
  cookiesFile?: string;
  username?: string;
  sessionFile?: string;
  videoQuality?: TikwmVideoQuality;
  downloadMusic: boolean;
  musicOnly: boolean;
};

export function parseDownloadCommand(
  args: readonly string[],
): ParsedDownloadCommand {
  const options = readDownloadOptions(args);
  validateOptionCombinations(options);
  validateProviderOptions(options);

  const { target, provider, items, writeMetadata, metadataOnly } = options;
  switch (provider) {
    case "auto":
      return { action: "download", request: { ...target, provider, ...items } };
    case "aria2c":
      return {
        action: "download",
        request: { ...target, provider, fileName: options.fileName },
      };
    case "yt-dlp":
      return buildYtDlpCommand(options);
    case "instaloader":
      return buildInstaloaderCommand(options);
    case "btch":
    case "tikwm":
      if (metadataOnly) {
        return { action: "metadata", provider, request: target };
      }
      if (provider === "btch") {
        return {
          action: "download",
          request: { ...target, provider, writeMetadata, ...items },
        };
      }
      return {
        action: "download",
        request: {
          ...target,
          provider,
          videoQuality: options.videoQuality,
          writeMetadata,
          downloadMusic: options.downloadMusic,
          musicOnly: options.musicOnly,
          ...items,
        },
      };
  }
}

function readDownloadOptions(args: readonly string[]): DownloadOptions {
  const url = args[0];
  if (!url) {
    throw new CliUsageError("download URL is required");
  }

  const options: DownloadOptions = {
    target: { url, outputDir: undefined },
    provider: "auto",
    items: {},
    writeMetadata: false,
    metadataOnly: false,
    includeComments: false,
    downloadMusic: false,
    musicOnly: false,
  };

  let itemSelection: MediaItemRange[] | undefined;
  let itemExclusion: MediaItemRange[] | undefined;
  let index = 1;
  const readValue = (option: string) => readOptionValue(args, index++, option);
  while (index < args.length) {
    const option = args[index++];
    switch (option) {
      case "--provider":
        options.provider = readProvider(readValue(option));
        break;
      case "--dir":
        options.target.outputDir = readValue(option);
        break;
      case "--items":
        itemSelection = readMediaItemSelection(readValue(option), option);
        break;
      case "--exclude-items":
        itemExclusion = readMediaItemSelection(readValue(option), option);
        break;
      case "--out":
        options.fileName = readValue(option);
        break;
      case "--template":
        options.outputTemplate = readValue(option);
        break;
      case "--resolution":
        options.maxResolution = readPositiveInteger(readValue(option), option);
        break;
      case "--with-metadata":
        options.writeMetadata = true;
        break;
      case "--metadata-only":
        options.metadataOnly = true;
        break;
      case "--meta":
        options.metadataFieldNames = readMetadataFieldNames(readValue(option));
        break;
      case "--comments":
        options.includeComments = true;
        break;
      case "--comment-limit":
        options.commentLimit = readPositiveInteger(readValue(option), option);
        break;
      case "--cookies-file":
        options.cookiesFile = readValue(option);
        break;
      case "--username":
        options.username = readValue(option);
        break;
      case "--session-file":
        options.sessionFile = readValue(option);
        break;
      case "--quality":
        options.videoQuality = readTikwmVideoQuality(readValue(option));
        break;
      case "--music":
        options.downloadMusic = true;
        break;
      case "--music-only":
        options.musicOnly = true;
        break;
      default:
        throw new CliUsageError(`unknown option: ${option}`);
    }
  }
  if (itemSelection) options.items.itemSelection = itemSelection;
  if (itemExclusion) options.items.itemExclusion = itemExclusion;
  return options;
}

function validateOptionCombinations(options: DownloadOptions): void {
  const {
    provider,
    writeMetadata,
    metadataOnly,
    downloadMusic,
    musicOnly,
    videoQuality,
    items,
  } = options;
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

  const hasItemFilter = items.itemSelection || items.itemExclusion;

  if (hasItemFilter && metadataOnly) {
    throw new CliUsageError(
      "--items and --exclude-items cannot be used with --metadata-only",
    );
  }

  if (hasItemFilter && (provider === "aria2c" || provider === "yt-dlp")) {
    throw new CliUsageError(
      "--items and --exclude-items are supported only by Instagram, Threads, and TikTok photo downloads",
    );
  }

  if (hasItemFilter && musicOnly) {
    throw new CliUsageError(
      "--items and --exclude-items cannot be used with --music-only",
    );
  }

  if (options.commentLimit !== undefined && !options.includeComments) {
    throw new CliUsageError("--comment-limit requires --comments");
  }

  const hasMetadataOptions =
    options.metadataFieldNames !== undefined || options.includeComments;

  if (hasMetadataOptions && !writeMetadata && !metadataOnly) {
    throw new CliUsageError(
      "--meta, --comments, and --comment-limit require --with-metadata or --metadata-only",
    );
  }

  if (Boolean(options.username) !== Boolean(options.sessionFile)) {
    throw new CliUsageError(
      "--username and --session-file must be used together",
    );
  }
}

function validateProviderOptions(options: DownloadOptions): void {
  const { provider, fileName, metadataFieldNames } = options;
  const hasYtDlpOptions =
    options.outputTemplate ||
    options.maxResolution !== undefined ||
    options.includeComments ||
    options.cookiesFile;
  const hasTikwmOptions =
    options.videoQuality || options.downloadMusic || options.musicOnly;
  const hasSession = options.username || options.sessionFile;

  if (provider === "auto" || provider === "aria2c") {
    const hasMediaOptions =
      options.writeMetadata ||
      options.metadataOnly ||
      hasYtDlpOptions ||
      hasTikwmOptions ||
      hasSession;
    if (provider === "auto" && (fileName || hasMediaOptions)) {
      throw new CliUsageError(
        "provider-specific options require an explicit provider",
      );
    }
    if (provider === "aria2c" && hasMediaOptions) {
      throw new CliUsageError(
        "metadata and provider options are not supported by aria2c",
      );
    }
    return;
  }

  if (fileName) {
    throw new CliUsageError("--out requires --provider aria2c");
  }
  if (provider !== "yt-dlp" && hasYtDlpOptions) {
    throw new CliUsageError("yt-dlp options require --provider yt-dlp");
  }
  if (provider !== "tikwm" && hasTikwmOptions) {
    throw new CliUsageError("TikWM options require --provider tikwm");
  }
  if (metadataFieldNames && (provider === "btch" || provider === "tikwm")) {
    const name = provider === "btch" ? "BTCH" : "TikWM";
    throw new CliUsageError(`--meta is not supported by ${name}`);
  }
  if (provider !== "instaloader" && hasSession) {
    throw new CliUsageError(
      "--username and --session-file require --provider instaloader",
    );
  }
}

function buildYtDlpCommand(options: DownloadOptions): ParsedDownloadCommand {
  const {
    target,
    outputTemplate,
    maxResolution,
    writeMetadata,
    includeComments,
    commentLimit,
    cookiesFile,
  } = options;
  const metadataFields = readMetadataFields(
    options.metadataFieldNames,
    ytDlpMetadataFields,
    "yt-dlp",
  );
  if (metadataFields?.includes("comments") && !includeComments) {
    throw new CliUsageError("the comments metadata field requires --comments");
  }

  const metadata = {
    metadataFields,
    includeComments,
    commentLimit,
    cookiesFile,
  };
  if (options.metadataOnly) {
    if (outputTemplate || maxResolution !== undefined) {
      throw new CliUsageError(
        "--metadata-only does not accept --template or --resolution",
      );
    }
    return {
      action: "metadata",
      provider: "yt-dlp",
      request: { ...target, ...metadata },
    };
  }

  return {
    action: "download",
    request: {
      ...target,
      provider: "yt-dlp",
      outputTemplate,
      maxResolution,
      writeMetadata,
      ...metadata,
    },
  };
}

function buildInstaloaderCommand(
  options: DownloadOptions,
): ParsedDownloadCommand {
  const { target, username, sessionFile, writeMetadata, items } = options;
  const metadataFields = readMetadataFields(
    options.metadataFieldNames,
    instaloaderMetadataFields,
    "Instaloader",
  );
  const metadata = { metadataFields, username, sessionFile };
  if (options.metadataOnly) {
    return {
      action: "metadata",
      provider: "instaloader",
      request: { ...target, ...metadata },
    };
  }

  return {
    action: "download",
    request: {
      ...target,
      provider: "instaloader",
      writeMetadata,
      ...metadata,
      ...items,
    },
  };
}

function readMetadataFields<Field extends string>(
  names: readonly string[] | undefined,
  fields: readonly Field[],
  provider: string,
): Field[] | undefined {
  return names?.map((name) => {
    const field = fields.find((candidate) => candidate === name);
    if (field === undefined) {
      throw new CliUsageError(`unknown ${provider} metadata field: ${name}`);
    }
    return field;
  });
}

function readProvider(value: string): DownloadProvider {
  const provider = downloadProviders.find((candidate) => candidate === value);
  if (!provider) {
    throw new CliUsageError(`unknown provider: ${value}`);
  }
  return provider;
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

function readTikwmVideoQuality(value: string): TikwmVideoQuality {
  const quality = tikwmVideoQualities.find((candidate) => candidate === value);
  if (!quality) {
    throw new CliUsageError(
      `--quality must be one of: ${tikwmVideoQualities.join(", ")}`,
    );
  }
  return quality;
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
