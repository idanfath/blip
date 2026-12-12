import {
  defaultMediaSplitOptions,
  mediaAudioFormats,
  mediaCompressionLevels,
  mediaRemuxFormats,
  mediaSplitStrategies,
  mediaThumbnailFormats,
  mediaVideoFormats,
  type MediaCompressionLevel,
  type MediaConvertFormat,
  type MediaRemuxFormat,
  type MediaSplitStrategy,
  type MediaThumbnailFormat,
  type MediaVideoFormat,
} from "@src/services/media-processor/index.ts";
import {
  vertexVideoModels,
  videoAspectRatios,
  videoGenerationSeconds,
  type VertexVideoModel,
  type VideoAspectRatio,
  type VideoGenerationSeconds,
} from "@src/services/video/index.ts";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";

import {
  parseInspection,
  readChoice,
  validateDestination,
  type ParsedDestination,
} from "./media-options.ts";
type MediaCommandDomain = "audio" | "video";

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
      return parseInspection(
        readRequiredInput(operationArgs, domain),
        operationArgs,
      );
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
      model = readChoice(
        readOptionValue(args, ++index, option),
        option,
        vertexVideoModels,
      );
    } else if (option === "--seconds") {
      seconds = readVideoGenerationSeconds(
        readOptionValue(args, ++index, option),
      );
    } else if (option === "--aspect") {
      aspectRatio = readChoice(
        readOptionValue(args, ++index, option),
        option,
        videoAspectRatios,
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

  validateDestination({ outputPath, overwrite, replace: false });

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
        format = readChoice(
          value.toLowerCase(),
          "--to",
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
      level = readChoice(
        value.toLowerCase(),
        "--level",
        mediaCompressionLevels,
      );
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
      format = readChoice(
        value.toLowerCase(),
        "--to",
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
      strategy = readChoice(
        readOptionValue(args, ++index, option),
        option,
        mediaSplitStrategies,
      );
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
        readOptionValue(args, ++index, option),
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
      format = readChoice(value.toLowerCase(), "--to", mediaRemuxFormats);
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
        format = readChoice(value.toLowerCase(), "--to", mediaThumbnailFormats);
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
      format = readChoice(value.toLowerCase(), "--to", mediaVideoFormats);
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
      format = readChoice(value.toLowerCase(), "--to", mediaVideoFormats);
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
      format = readChoice(value.toLowerCase(), "--to", mediaVideoFormats);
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
    const option = args[index] ?? "";

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
    } else if (option === "--force") {
      overwrite = true;
    } else if (option === "--replace") {
      if (!allowReplace) {
        throw new CliUsageError("--replace is not supported for thumbnails");
      }
      replace = true;
    } else if (!parseSpecificFlag(option)) {
      const value = readOptionValue(args, ++index, option);
      if (!parseSpecific(option, value)) {
        throw new CliUsageError(`unknown option: ${option}`);
      }
    }
  }

  const destination = { outputPath, overwrite, replace };
  validateDestination(destination);
  return destination;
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

export function parseMediaTimestamp(
  value: string,
  option = "timestamp",
): number {
  const duration = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/i.exec(value);
  if (duration) {
    const unit = duration[2]?.toLowerCase();
    const multiplier =
      unit === "ms" ? 0.001 : unit === "m" ? 60 : unit === "h" ? 3600 : 1;
    const seconds = Number(duration[1]) * multiplier;
    if (Number.isFinite(seconds)) return seconds;
  }

  const clock = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(value);
  if (clock) {
    const hours = Number(clock[1] ?? 0);
    const minutes = Number(clock[2]);
    const seconds = Number(clock[3]);
    const total = hours * 3600 + minutes * 60 + seconds;
    if (minutes < 60 && seconds < 60 && Number.isFinite(total)) return total;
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

function readSilenceThreshold(value: string): number {
  const threshold = Number(value);

  if (!Number.isFinite(threshold) || threshold < -100 || threshold >= 0) {
    throw new CliUsageError(
      "--silence-threshold must be between -100 and 0 dB",
    );
  }

  return threshold;
}
