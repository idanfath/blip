import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, parse } from "node:path";

import {
  commitStagedFiles,
  type StagedFile,
} from "@src/shared/files/commit-staged-files.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

import { defaultFfmpegConfig, type FfmpegConfig } from "../config.ts";
import {
  mediaVideoFormats,
  type CompressMediaRequest,
  type ConvertMediaRequest,
  type CropMediaRequest,
  type FfmpegDiagnostic,
  type InspectMediaRequest,
  type InspectMediaResult,
  type MediaSplitManifest,
  type MediaSplitManifestPart,
  type MediaTransformResult,
  type MediaVideoFormat,
  type RemuxMediaRequest,
  type ResizeMediaRequest,
  type RotateMediaRequest,
  type SplitMediaRequest,
  type SplitMediaResult,
  type ThumbnailMediaRequest,
  type TrimMediaRequest,
} from "../types.ts";
import {
  buildCompressionArgs,
  buildConvertArgs,
  buildCropFilter,
  buildRemuxArgs,
  buildResizeFilter,
  buildRotateFilter,
  buildSilenceDetectionArgs,
  buildThumbnailArgs,
  buildTrimArgs,
  buildVideoFilterArgs,
} from "./ffmpeg-args.ts";
import {
  commitOutput,
  ensureOutputDirectory,
  prepareOutput,
  resolveSplitOutputDir,
  type ValidatedInput,
  validateInput,
  validateOutputFile,
  validateSplitTargets,
} from "./ffmpeg-files.ts";
import {
  buildProbeArgs,
  hasVideo,
  parseProbeResult,
  requireVideoStream,
  validateRemuxStreams,
  validateRequiredStream,
} from "./ffmpeg-probe.ts";
import {
  buildSplitRanges,
  findSilenceTrimRange,
  parseSilenceIntervals,
  readAudioDuration,
  type TimeRange,
  validateSplitOptions,
  validateTimestamp,
  validateTimestampWithinMedia,
  validateTrimRange,
  validateTrimRangeWithinMedia,
} from "./ffmpeg-ranges.ts";
import {
  readInputAudioFormat,
  validateCompressionLevel,
  validateConvertFormat,
  validateCrop,
  validateCropBounds,
  validateRemuxFormat,
  validateResizeDimensions,
  validateRotationDegrees,
  validateThumbnailFormat,
  validateVideoFormat,
} from "./ffmpeg-validation.ts";

type FfmpegDependencies = {
  which: (binary: string) => string | null;
  runProcess: typeof runProcess;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;
const requiredEncoders = [
  "aac",
  "flac",
  "libmp3lame",
  "libopus",
  "libvpx-vp9",
  "libx264",
  "mjpeg",
  "png",
  "pcm_s16le",
] as const;
const requiredFilters = [
  "asetpts",
  "atrim",
  "crop",
  "hflip",
  "rotate",
  "scale",
  "setsar",
  "silencedetect",
  "transpose",
  "vflip",
] as const;
const silenceThresholdDb = -50;
const silenceDurationSeconds = 0.1;

export class FfmpegProvider {
  readonly config: FfmpegConfig;
  private readonly dependencies: FfmpegDependencies;

  constructor(
    config: Partial<FfmpegConfig> = {},
    dependencies: Partial<FfmpegDependencies> = {},
  ) {
    this.config = {
      binary: config.binary?.trim() || defaultFfmpegConfig.binary,
      probeBinary:
        config.probeBinary?.trim() || defaultFfmpegConfig.probeBinary,
      timeoutMs: config.timeoutMs ?? defaultFfmpegConfig.timeoutMs,
    };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async inspect(request: InspectMediaRequest): Promise<InspectMediaResult> {
    const input = await validateInput(request.inputPath);
    return this.probe(input.path, input.sizeBytes);
  }

  async convert(request: ConvertMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const format = validateConvertFormat(request.format);

    if (
      request.trimSilence === true &&
      (mediaVideoFormats as readonly string[]).includes(format)
    ) {
      throw new TypeError("silence trimming requires an audio output format");
    }

    const inspection = await this.probe(
      input.path,
      input.sizeBytes,
      request.signal,
    );
    validateRequiredStream(inspection, format);
    const binary = this.resolveBinary(this.config.binary, "FFmpeg");
    const silenceTrimRange =
      request.trimSilence === true
        ? await this.detectSilenceTrimRange(
            binary,
            input.path,
            inspection,
            request.signal,
          )
        : undefined;
    const prepared = await prepareOutput(input.path, {
      ...request,
      format,
      operation: "convert",
    });

    try {
      const args = buildConvertArgs(
        input.path,
        prepared.temporaryPath,
        format,
        silenceTrimRange,
      );
      await this.execute(binary, args, "FFmpeg conversion", request.signal);
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
        request.signal,
      );
      validateRequiredStream(outputInspection, format);
      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation: "convert",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format,
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async compress(request: CompressMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const level = validateCompressionLevel(request.level ?? "balanced");
    const inspection = await this.probe(input.path, input.sizeBytes);

    if (!hasVideo(inspection)) {
      throw new TypeError("media compression requires a video stream");
    }

    const prepared = await prepareOutput(input.path, {
      ...request,
      format: "mp4",
      operation: "compress",
    });

    try {
      const binary = this.resolveBinary(this.config.binary, "FFmpeg");
      const args = buildCompressionArgs(
        input.path,
        prepared.temporaryPath,
        level,
      );
      await this.execute(binary, args, "FFmpeg compression");
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
      );

      if (!hasVideo(outputInspection)) {
        throw new Error("FFmpeg compression produced no video stream");
      }

      if (output.sizeBytes >= input.sizeBytes) {
        throw new Error("FFmpeg compression did not produce a smaller file");
      }

      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation: "compress",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format: "mp4",
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        compressionLevel: level,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async trim(request: TrimMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const range = validateTrimRange(request.startSeconds, request.endSeconds);
    const format = validateConvertFormat(request.format ?? "mp4");
    const inspection = await this.probe(
      input.path,
      input.sizeBytes,
      request.signal,
    );
    validateRequiredStream(inspection, format);
    validateTrimRangeWithinMedia(range, inspection, format);
    const prepared = await prepareOutput(input.path, {
      ...request,
      format,
      operation: "trim",
    });

    try {
      const binary = this.resolveBinary(this.config.binary, "FFmpeg");
      const args = buildTrimArgs(
        input.path,
        prepared.temporaryPath,
        format,
        range,
      );
      await this.execute(binary, args, "FFmpeg trim", request.signal);
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
        request.signal,
      );
      validateRequiredStream(outputInspection, format);
      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation: "trim",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format,
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        startSeconds: range.startSeconds,
        endSeconds: range.endSeconds,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async split(request: SplitMediaRequest): Promise<SplitMediaResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const format = readInputAudioFormat(input.path);
    const options = validateSplitOptions(request);
    const inspection = await this.probe(
      input.path,
      input.sizeBytes,
      request.signal,
    );
    validateRequiredStream(inspection, format);
    const durationSeconds = readAudioDuration(inspection, "audio splitting");
    const binary = this.resolveBinary(this.config.binary, "FFmpeg");
    const silenceIntervals =
      options.strategy === "silence-before"
        ? await this.detectSilenceIntervals(
            binary,
            input.path,
            options.silenceThresholdDb,
            options.minimumSilenceSeconds,
            request.signal,
          )
        : [];
    const ranges = buildSplitRanges(durationSeconds, options, silenceIntervals);
    const outputDir = resolveSplitOutputDir(input.path, request.outputDir);
    await ensureOutputDirectory(outputDir);
    const inputName = parse(input.path).name;
    const parts = ranges.map((range, index) => {
      const file = `${inputName}-${String(index + 1).padStart(3, "0")}.${format}`;
      return { range, file, outputPath: join(outputDir, file) };
    });
    const outputPaths = parts.map((part) => part.outputPath);
    const manifestPath = join(outputDir, "manifest.json");
    await validateSplitTargets(
      [...outputPaths, manifestPath],
      request.overwrite === true,
    );
    const stagingDir = join(outputDir, `.blip-split-${randomUUID()}`);
    await mkdir(stagingDir);

    try {
      const manifestParts: MediaSplitManifestPart[] = [];
      const stagedFiles: StagedFile[] = [];

      for (const [index, { range, file, outputPath }] of parts.entries()) {
        const temporaryPath = join(stagingDir, file);
        const args = buildTrimArgs(input.path, temporaryPath, format, range);
        await this.execute(
          binary,
          args,
          `FFmpeg split part ${index + 1}`,
          request.signal,
        );
        const output = await validateOutputFile(temporaryPath);
        const outputInspection = await this.probe(
          temporaryPath,
          output.sizeBytes,
          request.signal,
        );
        validateRequiredStream(outputInspection, format);
        stagedFiles.push({ temporaryPath, outputPath });
        manifestParts.push({
          index: index + 1,
          file,
          startMs: Math.round(range.startSeconds * 1000),
          endMs: Math.round(range.endSeconds * 1000),
          durationMs: Math.round(
            (range.endSeconds - range.startSeconds) * 1000,
          ),
        });
      }

      const manifest: MediaSplitManifest = {
        version: 1,
        inputPath: input.path,
        format,
        strategy: options.strategy,
        targetDurationMs: Math.round(options.targetDurationSeconds * 1000),
        searchWindowMs: Math.round(options.searchWindowSeconds * 1000),
        minimumSilenceMs: Math.round(options.minimumSilenceSeconds * 1000),
        silenceThresholdDb: options.silenceThresholdDb,
        parts: manifestParts,
      };
      const temporaryManifestPath = join(stagingDir, "manifest.json");
      await writeFile(
        temporaryManifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        { flag: "wx" },
      );
      stagedFiles.push({
        temporaryPath: temporaryManifestPath,
        outputPath: manifestPath,
      });
      await commitStagedFiles(
        stagedFiles,
        request.overwrite === true,
        "audio split",
      );

      return {
        provider: "ffmpeg",
        operation: "split",
        inputPath: input.path,
        outputDir,
        outputPaths,
        manifestPath,
        manifest,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(stagingDir, { recursive: true, force: true });
    }
  }

  async resize(request: ResizeMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const dimensions = validateResizeDimensions(request.width, request.height);
    const format = validateVideoFormat(request.format ?? "mp4");
    const inspection = await this.probe(input.path, input.sizeBytes);
    requireVideoStream(inspection, "media resize");

    return this.applyVideoFilter(
      request,
      input,
      format,
      "resize",
      buildResizeFilter(dimensions.width, dimensions.height),
      startedAt,
    );
  }

  async crop(request: CropMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const crop = validateCrop(request);
    const format = validateVideoFormat(request.format ?? "mp4");
    const inspection = await this.probe(input.path, input.sizeBytes);
    const stream = requireVideoStream(inspection, "media crop");
    validateCropBounds(crop, stream);

    return this.applyVideoFilter(
      request,
      input,
      format,
      "crop",
      buildCropFilter(crop),
      startedAt,
    );
  }

  async rotate(request: RotateMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const degrees = validateRotationDegrees(request.degrees);
    const format = validateVideoFormat(request.format ?? "mp4");
    const inspection = await this.probe(input.path, input.sizeBytes);
    requireVideoStream(inspection, "media rotate");

    return this.applyVideoFilter(
      request,
      input,
      format,
      "rotate",
      buildRotateFilter(degrees),
      startedAt,
    );
  }

  async remux(request: RemuxMediaRequest): Promise<MediaTransformResult> {
    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const format = validateRemuxFormat(request.format);
    const inspection = await this.probe(input.path, input.sizeBytes);
    const prepared = await prepareOutput(input.path, {
      ...request,
      format,
      operation: "remux",
    });

    try {
      const binary = this.resolveBinary(this.config.binary, "FFmpeg");
      const args = buildRemuxArgs(input.path, prepared.temporaryPath);
      await this.execute(binary, args, "FFmpeg remux");
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
      );
      validateRemuxStreams(inspection, outputInspection);
      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation: "remux",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format,
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async thumbnail(
    request: ThumbnailMediaRequest,
  ): Promise<MediaTransformResult> {
    if ("replace" in request) {
      throw new TypeError("media thumbnail does not support replace");
    }

    const startedAt = performance.now();
    const input = await validateInput(request.inputPath);
    const timestampSeconds = validateTimestamp(
      request.timestampSeconds,
      "thumbnail timestamp",
    );
    const format = validateThumbnailFormat(request.format ?? "jpeg");
    const inspection = await this.probe(input.path, input.sizeBytes);

    if (!hasVideo(inspection)) {
      throw new TypeError("media thumbnail requires a video stream");
    }

    validateTimestampWithinMedia(
      timestampSeconds,
      inspection,
      "thumbnail timestamp",
    );
    const prepared = await prepareOutput(input.path, {
      outputPath: request.outputPath,
      overwrite: request.overwrite,
      format,
      operation: "thumbnail",
    });

    try {
      const binary = this.resolveBinary(this.config.binary, "FFmpeg");
      const args = buildThumbnailArgs(
        input.path,
        prepared.temporaryPath,
        timestampSeconds,
        format,
      );
      await this.execute(binary, args, "FFmpeg thumbnail");
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
      );

      if (!hasVideo(outputInspection)) {
        throw new Error("FFmpeg thumbnail produced no image stream");
      }

      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation: "thumbnail",
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format,
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        timestampSeconds,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  private async applyVideoFilter(
    request: ResizeMediaRequest | CropMediaRequest | RotateMediaRequest,
    input: ValidatedInput,
    format: MediaVideoFormat,
    operation: "resize" | "crop" | "rotate",
    filter: string,
    startedAt: number,
  ): Promise<MediaTransformResult> {
    const prepared = await prepareOutput(input.path, {
      ...request,
      format,
      operation,
    });

    try {
      const binary = this.resolveBinary(this.config.binary, "FFmpeg");
      const args = buildVideoFilterArgs(
        input.path,
        prepared.temporaryPath,
        format,
        filter,
      );
      await this.execute(binary, args, `FFmpeg ${operation}`);
      const output = await validateOutputFile(prepared.temporaryPath);
      const outputInspection = await this.probe(
        prepared.temporaryPath,
        output.sizeBytes,
      );
      if (!hasVideo(outputInspection)) {
        throw new Error(`FFmpeg ${operation} produced no video stream`);
      }
      await commitOutput(prepared, input.path, request.overwrite === true);

      return {
        provider: "ffmpeg",
        operation,
        inputPath: input.path,
        outputPath: prepared.outputPath,
        format,
        sizeBytes: output.sizeBytes,
        inputSizeBytes: input.sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await rm(prepared.temporaryPath, { force: true });
    }
  }

  async diagnose(): Promise<FfmpegDiagnostic[]> {
    return Promise.all([
      this.diagnoseTool("ffmpeg", this.config.binary, true),
      this.diagnoseTool("ffprobe", this.config.probeBinary, false),
    ]);
  }

  private async probe(
    inputPath: string,
    sizeBytes: number,
    signal?: AbortSignal,
  ): Promise<InspectMediaResult> {
    const startedAt = performance.now();
    const binary = this.resolveBinary(this.config.probeBinary, "ffprobe");
    const result = await this.execute(
      binary,
      buildProbeArgs(inputPath),
      "ffprobe inspection",
      signal,
    );

    return parseProbeResult(
      result.stdout,
      inputPath,
      sizeBytes,
      Math.round(performance.now() - startedAt),
    );
  }

  private async detectSilenceTrimRange(
    binary: string,
    inputPath: string,
    inspection: InspectMediaResult,
    signal?: AbortSignal,
  ): Promise<TimeRange | undefined> {
    const durationSeconds = readAudioDuration(inspection);
    const intervals = await this.detectSilenceIntervals(
      binary,
      inputPath,
      silenceThresholdDb,
      silenceDurationSeconds,
      signal,
    );

    return findSilenceTrimRange(intervals, durationSeconds);
  }

  private async detectSilenceIntervals(
    binary: string,
    inputPath: string,
    thresholdDb: number,
    minimumSilenceSeconds: number,
    signal?: AbortSignal,
  ): Promise<TimeRange[]> {
    const result = await this.execute(
      binary,
      buildSilenceDetectionArgs(inputPath, thresholdDb, minimumSilenceSeconds),
      "FFmpeg silence detection",
      signal,
    );

    return parseSilenceIntervals(result.stderr);
  }

  private async execute(
    binary: string,
    args: readonly string[],
    label: string,
    signal?: AbortSignal,
  ): Promise<ProcessResult> {
    let result: ProcessResult;

    try {
      result = await this.dependencies.runProcess(binary, args, {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: this.config.timeoutMs,
        signal,
      });
    } catch {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException("Aborted", "AbortError");
      }

      throw new Error(`${label} could not be started`);
    }

    if (result.timedOut) {
      throw new Error(`${label} timed out`);
    }

    if (result.exitCode !== 0) {
      throw new Error(`${label} failed with exit code ${result.exitCode}`);
    }

    return result;
  }

  private resolveBinary(binary: string, label: string): string {
    const resolvedPath = this.dependencies.which(binary);

    if (!resolvedPath) {
      throw new Error(`${label} executable was not found: ${binary}`);
    }

    return resolvedPath;
  }

  private async diagnoseTool(
    name: FfmpegDiagnostic["name"],
    configuredBinary: string,
    checkEncoders: boolean,
  ): Promise<FfmpegDiagnostic> {
    const resolvedPath = this.dependencies.which(configuredBinary);

    if (!resolvedPath) {
      return {
        name,
        ok: false,
        configuredBinary,
        error: `executable not found: ${configuredBinary}`,
      };
    }

    try {
      const options = {
        maxOutputBytes: maxProcessOutputBytes,
        timeoutMs: doctorTimeoutMs,
      };
      const versionResult = await this.dependencies.runProcess(
        resolvedPath,
        ["-version"],
        options,
      );
      const version = firstLine(versionResult.stdout || versionResult.stderr);

      if (versionResult.timedOut || versionResult.exitCode !== 0) {
        return diagnosticFailure(
          name,
          configuredBinary,
          resolvedPath,
          "version check failed",
        );
      }

      if (checkEncoders) {
        const encoderResult = await this.dependencies.runProcess(
          resolvedPath,
          ["-hide_banner", "-encoders"],
          options,
        );
        const missing = requiredEncoders.filter(
          (encoder) => !hasEncoder(encoderResult.stdout, encoder),
        );

        if (
          encoderResult.timedOut ||
          encoderResult.exitCode !== 0 ||
          missing.length > 0
        ) {
          return diagnosticFailure(
            name,
            configuredBinary,
            resolvedPath,
            missing.length > 0
              ? `required encoders unavailable: ${missing.join(", ")}`
              : "encoder capability check failed",
            version,
          );
        }

        const filterResult = await this.dependencies.runProcess(
          resolvedPath,
          ["-hide_banner", "-filters"],
          options,
        );
        const missingFilters = requiredFilters.filter(
          (filter) => !hasFilter(filterResult.stdout, filter),
        );

        if (
          filterResult.timedOut ||
          filterResult.exitCode !== 0 ||
          missingFilters.length > 0
        ) {
          return diagnosticFailure(
            name,
            configuredBinary,
            resolvedPath,
            missingFilters.length > 0
              ? `required filters unavailable: ${missingFilters.join(", ")}`
              : "filter capability check failed",
            version,
          );
        }
      }

      return {
        name,
        ok: true,
        configuredBinary,
        resolvedPath,
        ...(version ? { version } : {}),
      };
    } catch (error) {
      return diagnosticFailure(
        name,
        configuredBinary,
        resolvedPath,
        error instanceof Error ? error.message : "diagnostic failed",
      );
    }
  }
}

function hasEncoder(output: string, encoder: string): boolean {
  return new RegExp(`^\\s*[A-Z.]{6}\\s+${escapeRegExp(encoder)}\\s`, "m").test(
    output,
  );
}

function hasFilter(output: string, filter: string): boolean {
  return new RegExp(`^\\s*[TSC.]{2}\\s+${escapeRegExp(filter)}\\s`, "m").test(
    output,
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function firstLine(value: string): string | undefined {
  return value.split(/\r?\n/, 1)[0]?.trim() || undefined;
}

function diagnosticFailure(
  name: FfmpegDiagnostic["name"],
  configuredBinary: string,
  resolvedPath: string,
  error: string,
  version?: string,
): FfmpegDiagnostic {
  return {
    name,
    ok: false,
    configuredBinary,
    resolvedPath,
    ...(version ? { version } : {}),
    error,
  };
}
