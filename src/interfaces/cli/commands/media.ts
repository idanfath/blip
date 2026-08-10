import { createBlip } from "@src/bootstrap.ts";
import {
  mediaCompressionLevels,
  mediaConvertFormats,
  mediaRemuxFormats,
  mediaThumbnailFormats,
  mediaVideoFormats,
  type InspectMediaResult,
  type MediaCompressionLevel,
  type MediaConvertFormat,
  type MediaRemuxFormat,
  type MediaStreamInfo,
  type MediaThumbnailFormat,
  type MediaVideoFormat,
} from "@src/services/media-processor/index.ts";

import { CliUsageError } from "../errors.ts";

type ParsedDestination = {
  outputPath?: string;
  overwrite: boolean;
  replace: boolean;
};

export type ParsedInspectMediaCommand = {
  operation: "inspect";
  inputPath: string;
  json: boolean;
};

export type ParsedConvertMediaCommand = ParsedDestination & {
  operation: "convert";
  inputPath: string;
  format: MediaConvertFormat;
};

export type ParsedCompressMediaCommand = ParsedDestination & {
  operation: "compress";
  inputPath: string;
  level: MediaCompressionLevel;
};

export type ParsedTrimMediaCommand = ParsedDestination & {
  operation: "trim";
  inputPath: string;
  startSeconds: number;
  endSeconds: number;
  format: MediaVideoFormat;
};

export type ParsedRemuxMediaCommand = ParsedDestination & {
  operation: "remux";
  inputPath: string;
  format: MediaRemuxFormat;
};

export type ParsedThumbnailMediaCommand = Omit<
  ParsedDestination,
  "replace"
> & {
  operation: "thumbnail";
  inputPath: string;
  timestampSeconds: number;
  format: MediaThumbnailFormat;
};

export type ParsedMediaCommand =
  | ParsedInspectMediaCommand
  | ParsedConvertMediaCommand
  | ParsedCompressMediaCommand
  | ParsedTrimMediaCommand
  | ParsedRemuxMediaCommand
  | ParsedThumbnailMediaCommand;

export async function runMedia(args: readonly string[]): Promise<number> {
  const parsed = parseMediaCommand(args);
  const mediaProcessor = createBlip().mediaProcessor;

  if (parsed.operation === "inspect") {
    const result = await mediaProcessor.inspectMedia({
      inputPath: parsed.inputPath,
    });
    process.stdout.write(
      parsed.json
        ? formatMediaInspectionJson(result)
        : formatMediaInspection(result),
    );
    return 0;
  }

  const destination = {
    outputPath: parsed.outputPath,
    overwrite: parsed.overwrite,
    ...("replace" in parsed ? { replace: parsed.replace } : {}),
  };
  let result;

  switch (parsed.operation) {
    case "convert":
      result = await mediaProcessor.convertMedia({
        ...destination,
        inputPath: parsed.inputPath,
        format: parsed.format,
      });
      break;
    case "compress":
      result = await mediaProcessor.compressMedia({
        ...destination,
        inputPath: parsed.inputPath,
        level: parsed.level,
      });
      break;
    case "trim":
      result = await mediaProcessor.trimMedia({
        ...destination,
        inputPath: parsed.inputPath,
        startSeconds: parsed.startSeconds,
        endSeconds: parsed.endSeconds,
        format: parsed.format,
      });
      break;
    case "remux":
      result = await mediaProcessor.remuxMedia({
        ...destination,
        inputPath: parsed.inputPath,
        format: parsed.format,
      });
      break;
    case "thumbnail":
      result = await mediaProcessor.thumbnailMedia({
        outputPath: parsed.outputPath,
        overwrite: parsed.overwrite,
        inputPath: parsed.inputPath,
        timestampSeconds: parsed.timestampSeconds,
        format: parsed.format,
      });
      break;
  }

  process.stdout.write(`${result.outputPath}\n`);
  return 0;
}

export function parseMediaCommand(args: readonly string[]): ParsedMediaCommand {
  const operation = args[0];
  const operationArgs = args.slice(1);

  switch (operation) {
    case "inspect":
      return parseInspect(operationArgs);
    case "convert":
      return parseConvert(operationArgs);
    case "compress":
      return parseCompress(operationArgs);
    case "trim":
      return parseTrim(operationArgs);
    case "remux":
      return parseRemux(operationArgs);
    case "thumbnail":
      return parseThumbnail(operationArgs);
    case undefined:
      throw new CliUsageError(
        "media operation is required: inspect, convert, compress, trim, remux, thumbnail",
      );
    default:
      throw new CliUsageError(`unknown media operation: ${operation}`);
  }
}

export function formatMediaInspectionJson(result: InspectMediaResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

export function formatMediaInspection(result: InspectMediaResult): string {
  const lines = [
    `Format: ${result.formats.join(", ")}`,
    `Duration: ${formatDuration(result.durationSeconds)}`,
    `Size: ${formatByteSize(result.sizeBytes)}`,
  ];

  if (result.bitrate !== undefined) {
    lines.push(`Bitrate: ${formatBitrate(result.bitrate)}`);
  }

  lines.push("Streams:");
  for (const stream of result.streams) {
    lines.push(`  ${formatStream(stream)}`);
  }

  return `${lines.join("\n")}\n`;
}

function parseInspect(args: readonly string[]): ParsedInspectMediaCommand {
  const inputPath = readRequiredInput(args);
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--json") {
      json = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  return { operation: "inspect", inputPath, json };
}

function parseConvert(args: readonly string[]): ParsedConvertMediaCommand {
  const inputPath = readRequiredInput(args);
  let format: MediaConvertFormat | undefined;
  const destination = parseDestination(args, (option, value) => {
    if (option === "--to") {
      format = readFormat(value);
      return true;
    }
    return false;
  });

  if (!format) {
    throw new CliUsageError("media convert requires --to");
  }

  return { operation: "convert", inputPath, format, ...destination };
}

function parseCompress(args: readonly string[]): ParsedCompressMediaCommand {
  const inputPath = readRequiredInput(args);
  let level: MediaCompressionLevel = "balanced";
  const destination = parseDestination(args, (option, value) => {
    if (option === "--level") {
      level = readCompressionLevel(value);
      return true;
    }
    return false;
  });

  return { operation: "compress", inputPath, level, ...destination };
}

function parseTrim(args: readonly string[]): ParsedTrimMediaCommand {
  const inputPath = readRequiredInput(args);
  let startSeconds: number | undefined;
  let endSeconds: number | undefined;
  let format: MediaVideoFormat = "mp4";
  const destination = parseDestination(args, (option, value) => {
    if (option === "--start") {
      startSeconds = parseMediaTimestamp(value, option);
      return true;
    }
    if (option === "--end") {
      endSeconds = parseMediaTimestamp(value, option);
      return true;
    }
    if (option === "--to") {
      format = readVideoFormat(value);
      return true;
    }
    return false;
  });

  if (startSeconds === undefined || endSeconds === undefined) {
    throw new CliUsageError("media trim requires --start and --end");
  }

  if (endSeconds <= startSeconds) {
    throw new CliUsageError("--end must be after --start");
  }

  return {
    operation: "trim",
    inputPath,
    startSeconds,
    endSeconds,
    format,
    ...destination,
  };
}

function parseRemux(args: readonly string[]): ParsedRemuxMediaCommand {
  const inputPath = readRequiredInput(args);
  let format: MediaRemuxFormat | undefined;
  const destination = parseDestination(args, (option, value) => {
    if (option === "--to") {
      format = readRemuxFormat(value);
      return true;
    }
    return false;
  });

  if (!format) {
    throw new CliUsageError("media remux requires --to");
  }

  return { operation: "remux", inputPath, format, ...destination };
}

function parseThumbnail(args: readonly string[]): ParsedThumbnailMediaCommand {
  const inputPath = readRequiredInput(args);
  let timestampSeconds: number | undefined;
  let format: MediaThumbnailFormat = "jpeg";
  const destination = parseDestination(
    args,
    (option, value) => {
      if (option === "--at") {
        timestampSeconds = parseMediaTimestamp(value, option);
        return true;
      }
      if (option === "--to") {
        format = readThumbnailFormat(value);
        return true;
      }
      return false;
    },
    false,
  );

  if (timestampSeconds === undefined) {
    throw new CliUsageError("media thumbnail requires --at");
  }

  return {
    operation: "thumbnail",
    inputPath,
    timestampSeconds,
    format,
    outputPath: destination.outputPath,
    overwrite: destination.overwrite,
  };
}

function parseDestination(
  args: readonly string[],
  parseSpecific: (option: string, value: string) => boolean,
  allowReplace = true,
): ParsedDestination {
  let outputPath: string | undefined;
  let overwrite = false;
  let replace = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index]!;

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      if (!allowReplace) {
        throw new CliUsageError("--replace is not supported for thumbnails");
      }
      replace = true;
    } else {
      const value = readOptionValue(args, ++index, option);
      if (!parseSpecific(option, value)) {
        throw new CliUsageError(`unknown option: ${option}`);
      }
    }
  }

  if (outputPath !== undefined && replace) {
    throw new CliUsageError("--out cannot be combined with --replace");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return { outputPath, overwrite, replace };
}

function readRequiredInput(args: readonly string[]): string {
  const inputPath = args[0]?.trim();

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError("media input path is required");
  }

  return inputPath;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value || value.startsWith("-")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function readFormat(value: string): MediaConvertFormat {
  const format = value.toLowerCase();
  if ((mediaConvertFormats as readonly string[]).includes(format)) {
    return format as MediaConvertFormat;
  }

  throw new CliUsageError(
    `--to must be one of: ${mediaConvertFormats.join(", ")}`,
  );
}

function readCompressionLevel(value: string): MediaCompressionLevel {
  const level = value.toLowerCase();
  if ((mediaCompressionLevels as readonly string[]).includes(level)) {
    return level as MediaCompressionLevel;
  }

  throw new CliUsageError(
    `--level must be one of: ${mediaCompressionLevels.join(", ")}`,
  );
}

function readVideoFormat(value: string): MediaVideoFormat {
  const format = value.toLowerCase();
  if ((mediaVideoFormats as readonly string[]).includes(format)) {
    return format as MediaVideoFormat;
  }

  throw new CliUsageError(
    `--to must be one of: ${mediaVideoFormats.join(", ")}`,
  );
}

function readRemuxFormat(value: string): MediaRemuxFormat {
  const format = value.toLowerCase();
  if ((mediaRemuxFormats as readonly string[]).includes(format)) {
    return format as MediaRemuxFormat;
  }

  throw new CliUsageError(
    `--to must be one of: ${mediaRemuxFormats.join(", ")}`,
  );
}

function readThumbnailFormat(value: string): MediaThumbnailFormat {
  const format = value.toLowerCase();
  if ((mediaThumbnailFormats as readonly string[]).includes(format)) {
    return format as MediaThumbnailFormat;
  }

  throw new CliUsageError(
    `--to must be one of: ${mediaThumbnailFormats.join(", ")}`,
  );
}

export function parseMediaTimestamp(value: string, option = "timestamp"): number {
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const seconds = Number(value);
    if (Number.isFinite(seconds)) {
      return seconds;
    }
  }

  const parts = value.split(":");
  if (parts.length === 2 || parts.length === 3) {
    const [hoursText, minutesText, secondsText] =
      parts.length === 3 ? parts : ["0", parts[0], parts[1]];
    if (
      /^\d+$/.test(hoursText!) &&
      /^\d{1,2}$/.test(minutesText!) &&
      /^\d{1,2}(?:\.\d+)?$/.test(secondsText!)
    ) {
      const hours = Number(hoursText);
      const minutes = Number(minutesText);
      const seconds = Number(secondsText);
      if (minutes < 60 && seconds < 60) {
        return hours * 3600 + minutes * 60 + seconds;
      }
    }
  }

  throw new CliUsageError(
    `${option} must use seconds or [HH:]MM:SS[.sss]`,
  );
}

function formatStream(stream: MediaStreamInfo): string {
  const details = [`#${stream.index}`, stream.type, stream.codec];

  if (stream.width !== undefined && stream.height !== undefined) {
    details.push(`${stream.width}x${stream.height}`);
  }

  if (stream.framesPerSecond !== undefined) {
    details.push(`${formatNumber(stream.framesPerSecond)} fps`);
  }

  if (stream.sampleRate !== undefined) {
    details.push(`${stream.sampleRate} Hz`);
  }

  if (stream.channels !== undefined) {
    details.push(
      `${stream.channels} channel${stream.channels === 1 ? "" : "s"}`,
    );
  }

  if (stream.language) {
    details.push(stream.language);
  }

  return details.join(" | ");
}

function formatDuration(value: number | undefined): string {
  return value === undefined ? "unknown" : `${formatNumber(value)}s`;
}

function formatBitrate(value: number): string {
  return `${formatNumber(value / 1000)} kbps`;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0]!;

  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024;
    unit = units[index]!;
  }

  return `${value.toFixed(1)} ${unit}`;
}
