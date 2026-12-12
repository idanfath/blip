import { resolve } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import type {
  InspectMediaResult,
  MediaStreamInfo,
  MediaTransformResult,
  SplitMediaResult,
} from "@src/services/media-processor/index.ts";
import type { GenerateVideoResult } from "@src/services/video/index.ts";
import {
  parseAudioCommand,
  parseVideoCommand,
  type ParsedMediaCommand,
} from "./media.parse.ts";

export * from "./media.parse.ts";

export async function runAudio(args: readonly string[]): Promise<number> {
  return runMedia(parseAudioCommand(args));
}

export async function runVideo(args: readonly string[]): Promise<number> {
  return runMedia(parseVideoCommand(args));
}

async function runMedia(parsed: ParsedMediaCommand): Promise<number> {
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
  let result: MediaTransformResult;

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

  let value = bytes / 1024;
  let unit = "KB";

  for (const next of ["MB", "GB", "TB"]) {
    if (value < 1024) break;
    value /= 1024;
    unit = next;
  }

  return `${value.toFixed(1)} ${unit}`;
}
