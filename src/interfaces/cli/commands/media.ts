import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import {
  defaultMediaSplitOptions,
  mediaAudioFormats,
  mediaCompressionLevels,
  mediaRemuxFormats,
  mediaSplitStrategies,
  mediaThumbnailFormats,
  mediaVideoFormats,
  type InspectMediaResult,
  type MediaCompressionLevel,
  type MediaConvertFormat,
  type MediaRemuxFormat,
  type MediaSplitStrategy,
  type MediaStreamInfo,
  type MediaThumbnailFormat,
  type MediaVideoFormat,
  type SplitMediaResult,
} from "@src/services/media-processor/index.ts";
import {
  vertexVideoModels,
  videoAspectRatios,
  videoGenerationSeconds,
  type GenerateVideoResult,
  type VertexVideoModel,
  type VideoAspectRatio,
  type VideoGenerationSeconds,
} from "@src/services/video/index.ts";
import { resolve } from "node:path";

import { CliUsageError } from "../errors.ts";

type MediaCommandDomain = "audio" | "video";

type ParsedDestination = {
  outputPath?: string;
  overwrite: boolean;
  replace: boolean;
};

export type ParsedGenerateVideoCommand = {
  operation: "generate";
  prompt: string;
  model?: VertexVideoModel;
  seconds: VideoGenerationSeconds;
  aspectRatio: VideoAspectRatio;
  outputPath?: string;
  overwrite: boolean;
  json: boolean;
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
  trimSilence: boolean;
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
  format: MediaConvertFormat;
};

export type ParsedSplitAudioCommand = {
  operation: "split";
  inputPath: string;
  targetDurationSeconds: number;
  strategy: MediaSplitStrategy;
  searchWindowSeconds: number;
  minimumSilenceSeconds: number;
  silenceThresholdDb: number;
  outputDir?: string;
  overwrite: boolean;
  json: boolean;
};

export type ParsedRemuxMediaCommand = ParsedDestination & {
  operation: "remux";
  inputPath: string;
  format: MediaRemuxFormat;
};

export type ParsedThumbnailMediaCommand = Omit<ParsedDestination, "replace"> & {
  operation: "thumbnail";
  inputPath: string;
  timestampSeconds: number;
  format: MediaThumbnailFormat;
};

export type ParsedResizeMediaCommand = ParsedDestination & {
  operation: "resize";
  inputPath: string;
  width?: number;
  height?: number;
  format: MediaVideoFormat;
};

export type ParsedCropMediaCommand = ParsedDestination & {
  operation: "crop";
  inputPath: string;
  left: number;
  top: number;
  width: number;
  height: number;
  format: MediaVideoFormat;
};

export type ParsedRotateMediaCommand = ParsedDestination & {
  operation: "rotate";
  inputPath: string;
  degrees: number;
  format: MediaVideoFormat;
};

export type ParsedMediaCommand =
  | ParsedGenerateVideoCommand
  | ParsedInspectMediaCommand
  | ParsedConvertMediaCommand
  | ParsedCompressMediaCommand
  | ParsedTrimMediaCommand
  | ParsedSplitAudioCommand
  | ParsedRemuxMediaCommand
  | ParsedThumbnailMediaCommand
  | ParsedResizeMediaCommand
  | ParsedCropMediaCommand
  | ParsedRotateMediaCommand;

export function runAudio(args: readonly string[]): Promise<number> {
  return runMedia("audio", args);
}

export function runVideo(args: readonly string[]): Promise<number> {
  return runMedia("video", args);
}

async function runMedia(
  domain: MediaCommandDomain,
  args: readonly string[],
): Promise<number> {
  const parsed = parseMediaCommand(domain, args);

  if (parsed.operation === "generate") {
    const config = createAppConfig();
    const outputPath =
      parsed.outputPath ?? createDefaultVideoOutputPath(config.video.outputDir);
    const result = await createBlip(config).video.generate({
      prompt: parsed.prompt,
      model: parsed.model,
      seconds: parsed.seconds,
      aspectRatio: parsed.aspectRatio,
      outputPath,
      overwrite: parsed.overwrite,
    });

    if (!result.outputPath) {
      throw new Error("video command did not produce an output file");
    }

    process.stdout.write(
      parsed.json
        ? formatVideoGenerationJson(result)
        : `${result.outputPath}\n`,
    );
    return 0;
  }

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

  if (parsed.operation === "split") {
    const result = await mediaProcessor.splitMedia({
      inputPath: parsed.inputPath,
      targetDurationSeconds: parsed.targetDurationSeconds,
      strategy: parsed.strategy,
      searchWindowSeconds: parsed.searchWindowSeconds,
      minimumSilenceSeconds: parsed.minimumSilenceSeconds,
      silenceThresholdDb: parsed.silenceThresholdDb,
      outputDir: parsed.outputDir,
      overwrite: parsed.overwrite,
    });
    process.stdout.write(
      parsed.json
        ? formatAudioSplitJson(result)
        : formatAudioSplitResult(result),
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
        trimSilence: parsed.trimSilence,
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
    case "resize":
      result = await mediaProcessor.resizeMedia({
        ...destination,
        inputPath: parsed.inputPath,
        width: parsed.width,
        height: parsed.height,
        format: parsed.format,
      });
      break;
    case "crop":
      result = await mediaProcessor.cropMedia({
        ...destination,
        inputPath: parsed.inputPath,
        left: parsed.left,
        top: parsed.top,
        width: parsed.width,
        height: parsed.height,
        format: parsed.format,
      });
      break;
    case "rotate":
      result = await mediaProcessor.rotateMedia({
        ...destination,
        inputPath: parsed.inputPath,
        degrees: parsed.degrees,
        format: parsed.format,
      });
      break;
  }

  process.stdout.write(`${result.outputPath}\n`);
  return 0;
}

export function parseAudioCommand(args: readonly string[]): ParsedMediaCommand {
  return parseMediaCommand("audio", args);
}

export function parseVideoCommand(args: readonly string[]): ParsedMediaCommand {
  return parseMediaCommand("video", args);
}

function parseMediaCommand(
  domain: MediaCommandDomain,
  args: readonly string[],
): ParsedMediaCommand {
  const operation = args[0];
  const operationArgs = args.slice(1);

  switch (operation) {
    case "generate":
      if (domain === "video") {
        return parseGenerateVideo(operationArgs);
      }
      break;
    case "inspect":
      return parseInspect(domain, operationArgs);
    case "convert":
      return parseConvert(domain, operationArgs);
    case "compress":
      if (domain === "video") {
        return parseCompress(operationArgs);
      }
      break;
    case "trim":
      return parseTrim(domain, operationArgs);
    case "split":
      if (domain === "audio") {
        return parseSplitAudio(operationArgs);
      }
      break;
    case "remux":
      return parseRemux(domain, operationArgs);
    case "thumbnail":
      if (domain === "video") {
        return parseThumbnail(operationArgs);
      }
      break;
    case "resize":
      if (domain === "video") {
        return parseResize(operationArgs);
      }
      break;
    case "crop":
      if (domain === "video") {
        return parseCrop(operationArgs);
      }
      break;
    case "rotate":
      if (domain === "video") {
        return parseRotate(operationArgs);
      }
      break;
    case undefined:
      throw new CliUsageError(
        `${domain} operation is required: ${operationsForDomain(domain).join(", ")}`,
      );
  }

  throw new CliUsageError(`unknown ${domain} operation: ${operation}`);
}

export function formatVideoGenerationJson(result: GenerateVideoResult): string {
  return `${JSON.stringify(
    {
      provider: result.provider,
      model: result.model,
      prompt: result.prompt,
      seconds: result.seconds,
      aspectRatio: result.aspectRatio,
      contentType: result.contentType,
      outputPath: result.outputPath,
      durationMs: result.durationMs,
    },
    null,
    2,
  )}\n`;
}

export function createDefaultVideoOutputPath(
  outputDir: string,
  now: number = Date.now(),
): string {
  return resolve(outputDir, `video-${now}.mp4`);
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

export function formatAudioSplitJson(result: SplitMediaResult): string {
  return `${JSON.stringify(result.manifest, null, 2)}\n`;
}

export function formatAudioSplitResult(result: SplitMediaResult): string {
  return [
    `${result.outputPaths.length} audio parts written`,
    `  directory: ${result.outputDir}`,
    `  manifest: ${result.manifestPath}`,
    "",
  ].join("\n");
}

function parseGenerateVideo(
  args: readonly string[],
): ParsedGenerateVideoCommand {
  const prompt = args[0]?.trim();
  if (!prompt || prompt.startsWith("-")) {
    throw new CliUsageError("video generation prompt is required");
  }

  let model: VertexVideoModel | undefined;
  let seconds: VideoGenerationSeconds = 4;
  let aspectRatio: VideoAspectRatio = "16:9";
  let outputPath: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--model") {
      model = readVertexVideoModel(readOptionValue(args, ++index, option));
    } else if (option === "--seconds") {
      seconds = readVideoGenerationSeconds(
        readOptionValue(args, ++index, option),
      );
    } else if (option === "--aspect") {
      aspectRatio = readVideoAspectRatio(
        readOptionValue(args, ++index, option),
      );
    } else if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--json") {
      json = true;
    } else {
      throw new CliUsageError(`unknown option: ${option}`);
    }
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  return {
    operation: "generate",
    prompt,
    model,
    seconds,
    aspectRatio,
    outputPath,
    overwrite,
    json,
  };
}

function parseInspect(
  domain: MediaCommandDomain,
  args: readonly string[],
): ParsedInspectMediaCommand {
  const inputPath = readRequiredInput(args, domain);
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

function parseConvert(
  domain: MediaCommandDomain,
  args: readonly string[],
): ParsedConvertMediaCommand {
  const inputPath = readRequiredInput(args, domain);
  let format: MediaConvertFormat | undefined;
  let trimSilence = false;
  const destination = parseDestination(
    args,
    (option, value) => {
      if (option === "--to") {
        format = readFormat(
          value,
          domain === "video" ? mediaVideoFormats : mediaAudioFormats,
        );
        return true;
      }
      return false;
    },
    true,
    (option) => {
      if (option !== "--trim-silence") {
        return false;
      }

      if (domain !== "audio") {
        throw new CliUsageError(
          "--trim-silence is supported only by audio convert",
        );
      }

      trimSilence = true;
      return true;
    },
  );

  if (!format) {
    throw new CliUsageError(`${domain} convert requires --to`);
  }

  return {
    operation: "convert",
    inputPath,
    format,
    trimSilence,
    ...destination,
  };
}

function parseCompress(args: readonly string[]): ParsedCompressMediaCommand {
  const inputPath = readRequiredInput(args, "video");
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

function parseTrim(
  domain: MediaCommandDomain,
  args: readonly string[],
): ParsedTrimMediaCommand {
  const inputPath = readRequiredInput(args, domain);
  let startSeconds: number | undefined;
  let endSeconds: number | undefined;
  let format: MediaConvertFormat | undefined =
    domain === "video" ? "mp4" : undefined;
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
      format = readFormat(
        value,
        domain === "video" ? mediaVideoFormats : mediaAudioFormats,
      );
      return true;
    }
    return false;
  });

  if (startSeconds === undefined || endSeconds === undefined) {
    throw new CliUsageError(`${domain} trim requires --start and --end`);
  }

  if (endSeconds <= startSeconds) {
    throw new CliUsageError("--end must be after --start");
  }

  if (format === undefined) {
    throw new CliUsageError("audio trim requires --to");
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

function parseSplitAudio(args: readonly string[]): ParsedSplitAudioCommand {
  const inputPath = readRequiredInput(args, "audio");
  let targetDurationSeconds: number | undefined;
  let strategy: MediaSplitStrategy = defaultMediaSplitOptions.strategy;
  let searchWindowSeconds: number =
    defaultMediaSplitOptions.searchWindowSeconds;
  let minimumSilenceSeconds: number =
    defaultMediaSplitOptions.minimumSilenceSeconds;
  let silenceThresholdDb: number = defaultMediaSplitOptions.silenceThresholdDb;
  let outputDir: string | undefined;
  let overwrite = false;
  let json = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--duration") {
      targetDurationSeconds = parsePositiveDuration(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--strategy") {
      strategy = readSplitStrategy(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--search-window") {
      searchWindowSeconds = parsePositiveDuration(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--min-silence") {
      minimumSilenceSeconds = parsePositiveDuration(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--silence-threshold") {
      silenceThresholdDb = readSilenceThreshold(
        readSignedOptionValue(args, ++index, option),
      );
      continue;
    }

    if (option === "--out-dir") {
      outputDir = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown audio split option: ${option}`);
  }

  if (targetDurationSeconds === undefined) {
    throw new CliUsageError("audio split requires --duration");
  }

  return {
    operation: "split",
    inputPath,
    targetDurationSeconds,
    strategy,
    searchWindowSeconds,
    minimumSilenceSeconds,
    silenceThresholdDb,
    outputDir,
    overwrite,
    json,
  };
}

function parseRemux(
  domain: MediaCommandDomain,
  args: readonly string[],
): ParsedRemuxMediaCommand {
  const inputPath = readRequiredInput(args, domain);
  let format: MediaRemuxFormat | undefined;
  const destination = parseDestination(args, (option, value) => {
    if (option === "--to") {
      format = readRemuxFormat(value);
      return true;
    }
    return false;
  });

  if (!format) {
    throw new CliUsageError(`${domain} remux requires --to`);
  }

  return { operation: "remux", inputPath, format, ...destination };
}

function parseThumbnail(args: readonly string[]): ParsedThumbnailMediaCommand {
  const inputPath = readRequiredInput(args, "video");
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
    throw new CliUsageError("video thumbnail requires --at");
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

function parseResize(args: readonly string[]): ParsedResizeMediaCommand {
  const inputPath = readRequiredInput(args, "video");
  let width: number | undefined;
  let height: number | undefined;
  let format: MediaVideoFormat = "mp4";
  const destination = parseDestination(args, (option, value) => {
    if (option === "--width") {
      width = readEvenPositiveInteger(value, option);
      return true;
    }
    if (option === "--height") {
      height = readEvenPositiveInteger(value, option);
      return true;
    }
    if (option === "--to") {
      format = readVideoFormat(value);
      return true;
    }
    return false;
  });

  if (width === undefined && height === undefined) {
    throw new CliUsageError("video resize requires --width or --height");
  }

  return {
    operation: "resize",
    inputPath,
    width,
    height,
    format,
    ...destination,
  };
}

function parseCrop(args: readonly string[]): ParsedCropMediaCommand {
  const inputPath = readRequiredInput(args, "video");
  let left: number | undefined;
  let top: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let format: MediaVideoFormat = "mp4";
  const destination = parseDestination(args, (option, value) => {
    if (option === "--left") {
      left = readNonNegativeInteger(value, option);
      return true;
    }
    if (option === "--top") {
      top = readNonNegativeInteger(value, option);
      return true;
    }
    if (option === "--width") {
      width = readEvenPositiveInteger(value, option);
      return true;
    }
    if (option === "--height") {
      height = readEvenPositiveInteger(value, option);
      return true;
    }
    if (option === "--to") {
      format = readVideoFormat(value);
      return true;
    }
    return false;
  });

  if (
    left === undefined ||
    top === undefined ||
    width === undefined ||
    height === undefined
  ) {
    throw new CliUsageError(
      "video crop requires --left, --top, --width, and --height",
    );
  }

  return {
    operation: "crop",
    inputPath,
    left,
    top,
    width,
    height,
    format,
    ...destination,
  };
}

function parseRotate(args: readonly string[]): ParsedRotateMediaCommand {
  const inputPath = readRequiredInput(args, "video");
  let degrees: number | undefined;
  let format: MediaVideoFormat = "mp4";
  const destination = parseDestination(args, (option, value) => {
    if (option === "--degrees") {
      degrees = readNonNegativeFiniteNumber(value, option);
      return true;
    }
    if (option === "--to") {
      format = readVideoFormat(value);
      return true;
    }
    return false;
  });

  if (degrees === undefined) {
    throw new CliUsageError("video rotate requires --degrees");
  }

  return { operation: "rotate", inputPath, degrees, format, ...destination };
}

function parseDestination(
  args: readonly string[],
  parseSpecific: (option: string, value: string) => boolean,
  allowReplace = true,
  parseSpecificFlag: (option: string) => boolean = () => false,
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
    } else if (parseSpecificFlag(option)) {
      continue;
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

function readRequiredInput(
  args: readonly string[],
  domain: MediaCommandDomain,
): string {
  const inputPath = args[0]?.trim();

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError(`${domain} input path is required`);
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

function readFormat(
  value: string,
  allowedFormats: readonly MediaConvertFormat[],
): MediaConvertFormat {
  const format = value.toLowerCase();
  if ((allowedFormats as readonly string[]).includes(format)) {
    return format as MediaConvertFormat;
  }

  throw new CliUsageError(`--to must be one of: ${allowedFormats.join(", ")}`);
}

function operationsForDomain(domain: MediaCommandDomain): readonly string[] {
  return domain === "video"
    ? [
        "generate",
        "inspect",
        "convert",
        "compress",
        "trim",
        "remux",
        "thumbnail",
        "resize",
        "crop",
        "rotate",
      ]
    : ["inspect", "convert", "trim", "split", "remux"];
}

function readVertexVideoModel(value: string): VertexVideoModel {
  if ((vertexVideoModels as readonly string[]).includes(value)) {
    return value as VertexVideoModel;
  }
  throw new CliUsageError(
    `--model must be one of: ${vertexVideoModels.join(", ")}`,
  );
}

function readVideoGenerationSeconds(value: string): VideoGenerationSeconds {
  const seconds = Number(value);
  if (
    /^\d+$/.test(value) &&
    (videoGenerationSeconds as readonly number[]).includes(seconds)
  ) {
    return seconds as VideoGenerationSeconds;
  }
  throw new CliUsageError(
    `--seconds must be one of: ${videoGenerationSeconds.join(", ")}`,
  );
}

function readVideoAspectRatio(value: string): VideoAspectRatio {
  if ((videoAspectRatios as readonly string[]).includes(value)) {
    return value as VideoAspectRatio;
  }
  throw new CliUsageError(
    `--aspect must be one of: ${videoAspectRatios.join(", ")}`,
  );
}

function readEvenPositiveInteger(value: string, option: string): number {
  if (!/^\d+$/.test(value)) {
    throw new CliUsageError(`${option} must be a positive even integer`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed % 2 !== 0) {
    throw new CliUsageError(`${option} must be a positive even integer`);
  }

  return parsed;
}

function readNonNegativeInteger(value: string, option: string): number {
  if (!/^\d+$/.test(value)) {
    throw new CliUsageError(`${option} must be a non-negative integer`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new CliUsageError(`${option} must be a non-negative integer`);
  }

  return parsed;
}

function readNonNegativeFiniteNumber(value: string, option: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new CliUsageError(`${option} must be a non-negative finite number`);
  }

  return parsed;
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

export function parseMediaTimestamp(
  value: string,
  option = "timestamp",
): number {
  const durationMatch = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/i.exec(value);
  if (durationMatch) {
    const amount = Number(durationMatch[1]);
    const multiplier = {
      ms: 0.001,
      s: 1,
      m: 60,
      h: 3600,
    }[durationMatch[2]!.toLowerCase()]!;
    return amount * multiplier;
  }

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
    `${option} must use seconds, a duration suffix, or [HH:]MM:SS[.sss]`,
  );
}

function parsePositiveDuration(value: string, option: string): number {
  const duration = parseMediaTimestamp(value, option);

  if (duration <= 0) {
    throw new CliUsageError(`${option} must be greater than zero`);
  }

  return duration;
}

function readSplitStrategy(value: string): MediaSplitStrategy {
  if ((mediaSplitStrategies as readonly string[]).includes(value)) {
    return value as MediaSplitStrategy;
  }

  throw new CliUsageError(
    `--strategy must be one of: ${mediaSplitStrategies.join(", ")}`,
  );
}

function readSilenceThreshold(value: string): number {
  const threshold = Number(value);

  if (!Number.isFinite(threshold) || threshold < -100 || threshold >= 0) {
    throw new CliUsageError(
      "--silence-threshold must be between -100 and 0 dB",
    );
  }

  return threshold;
}

function readSignedOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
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
