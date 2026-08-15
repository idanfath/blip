import { randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, extname, join, parse, resolve } from "node:path";

import { isFileExistsError } from "@src/shared/files/write-output-file.ts";
import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import {
  defaultFfmpegConfig,
  defaultMediaSplitOptions,
  type FfmpegConfig,
} from "../config.ts";
import {
  mediaAudioFormats,
  mediaCompressionLevels,
  mediaConvertFormats,
  mediaRemuxFormats,
  mediaThumbnailFormats,
  mediaVideoFormats,
  type CompressMediaRequest,
  type ConvertMediaRequest,
  type CropMediaRequest,
  type FfmpegDiagnostic,
  type InspectMediaRequest,
  type InspectMediaResult,
  type MediaAudioFormat,
  type MediaCompressionLevel,
  type MediaConvertFormat,
  type MediaRemuxFormat,
  type MediaSplitManifest,
  type MediaSplitManifestPart,
  type MediaSplitStrategy,
  type MediaStreamInfo,
  type MediaThumbnailFormat,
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

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type FfmpegDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

type ValidatedInput = {
  path: string;
  sizeBytes: number;
};

type PreparedOutput = {
  outputPath: string;
  temporaryPath: string;
  replaceSamePath: boolean;
  removeSourceAfterWrite: boolean;
};

type FfmpegOutputFormat =
  | MediaConvertFormat
  | MediaRemuxFormat
  | MediaThumbnailFormat;

type FfmpegTransformOperation =
  | "convert"
  | "compress"
  | "trim"
  | "remux"
  | "thumbnail"
  | "resize"
  | "crop"
  | "rotate";

type SilenceTrimRange = {
  startSeconds: number;
  endSeconds: number;
};

type SplitRange = SilenceTrimRange;

type StagedSplitFile = {
  temporaryPath: string;
  outputPath: string;
};

const doctorTimeoutMs = 5000;
const maxProcessOutputBytes = 256 * 1024;
const maxProbeStreams = 128;
const maxSplitParts = 1000;
const probeEntries = [
  "format=format_name,format_long_name,duration,bit_rate",
  "stream=index,codec_type,codec_name,profile,width,height,pix_fmt,avg_frame_rate,sample_rate,channels,channel_layout,duration,bit_rate",
  "stream_tags=language",
  "stream_disposition=attached_pic",
].join(":");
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
const silenceEdgeToleranceSeconds = 0.05;
const silencePaddingSeconds = 0.05;

const compressionPresets = {
  light: { crf: "23", audioBitrate: "160k" },
  balanced: { crf: "28", audioBitrate: "128k" },
  strong: { crf: "32", audioBitrate: "96k" },
} satisfies Record<
  MediaCompressionLevel,
  { crf: string; audioBitrate: string }
>;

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
        range.startSeconds,
        range.endSeconds,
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
    const strategy = validateSplitStrategy(
      request.strategy ?? defaultMediaSplitOptions.strategy,
    );
    const targetDurationSeconds = validatePositiveDuration(
      request.targetDurationSeconds,
      "audio split duration",
    );
    const searchWindowSeconds = validatePositiveDuration(
      request.searchWindowSeconds ??
        defaultMediaSplitOptions.searchWindowSeconds,
      "audio split search window",
    );
    const minimumSilenceSeconds = validatePositiveDuration(
      request.minimumSilenceSeconds ??
        defaultMediaSplitOptions.minimumSilenceSeconds,
      "audio split minimum silence",
    );
    const silenceThresholdDb = validateSilenceThreshold(
      request.silenceThresholdDb ?? defaultMediaSplitOptions.silenceThresholdDb,
    );
    const inspection = await this.probe(
      input.path,
      input.sizeBytes,
      request.signal,
    );
    validateRequiredStream(inspection, format);
    const durationSeconds = readAudioDuration(inspection, "audio splitting");
    const binary = this.resolveBinary(this.config.binary, "FFmpeg");
    const silenceIntervals =
      strategy === "silence-before"
        ? await this.detectSilenceIntervals(
            binary,
            input.path,
            silenceThresholdDb,
            minimumSilenceSeconds,
            request.signal,
          )
        : [];
    const ranges = buildSplitRanges(
      durationSeconds,
      targetDurationSeconds,
      strategy,
      searchWindowSeconds,
      minimumSilenceSeconds,
      silenceIntervals,
    );
    const outputDir = resolveSplitOutputDir(input.path, request.outputDir);
    await ensureOutputDirectory(outputDir);
    const inputName = parse(input.path).name;
    const outputPaths = ranges.map((_, index) =>
      join(
        outputDir,
        `${inputName}-${String(index + 1).padStart(3, "0")}.${format}`,
      ),
    );
    const manifestPath = join(outputDir, "manifest.json");
    await validateSplitTargets(
      [...outputPaths, manifestPath],
      request.overwrite === true,
    );
    const stagingDir = join(outputDir, `.blip-split-${randomUUID()}`);
    await mkdir(stagingDir);

    try {
      const manifestParts: MediaSplitManifestPart[] = [];
      const stagedFiles: StagedSplitFile[] = [];

      for (let index = 0; index < ranges.length; index += 1) {
        const range = ranges[index]!;
        const file = `${inputName}-${String(index + 1).padStart(3, "0")}.${format}`;
        const temporaryPath = join(stagingDir, file);
        const args = buildTrimArgs(
          input.path,
          temporaryPath,
          format,
          range.startSeconds,
          range.endSeconds,
        );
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
        stagedFiles.push({ temporaryPath, outputPath: outputPaths[index]! });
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
        strategy,
        targetDurationMs: Math.round(targetDurationSeconds * 1000),
        searchWindowMs: Math.round(searchWindowSeconds * 1000),
        minimumSilenceMs: Math.round(minimumSilenceSeconds * 1000),
        silenceThresholdDb,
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
      await commitSplitFiles(stagedFiles, request.overwrite === true);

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
      [
        "-v",
        "error",
        "-of",
        "json",
        "-show_entries",
        probeEntries,
        "-i",
        inputPath,
      ],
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
  ): Promise<SilenceTrimRange | undefined> {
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
  ): Promise<SilenceTrimRange[]> {
    const result = await this.execute(
      binary,
      [
        "-hide_banner",
        "-loglevel",
        "info",
        "-nostdin",
        "-i",
        inputPath,
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-dn",
        "-af",
        `silencedetect=noise=${thresholdDb}dB:d=${formatSeconds(minimumSilenceSeconds)}`,
        "-f",
        "null",
        "-",
      ],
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
    } catch (error) {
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

function buildConvertArgs(
  inputPath: string,
  outputPath: string,
  format: MediaConvertFormat,
  silenceTrimRange?: SilenceTrimRange,
): string[] {
  const args = ffmpegPrefix(inputPath);
  const audioFilter = silenceTrimRange
    ? buildAudioTrimFilter(silenceTrimRange)
    : undefined;

  switch (format) {
    case "mp4":
      args.push(...mp4Args("23", "192k"));
      break;
    case "webm":
      args.push(...webmArgs());
      break;
    case "mp3":
      args.push(...audioArgs("libmp3lame", ["-q:a", "2"], audioFilter));
      break;
    case "m4a":
      args.push(...audioArgs("aac", ["-b:a", "192k"], audioFilter));
      break;
    case "opus":
      args.push(...audioArgs("libopus", ["-b:a", "128k"], audioFilter));
      break;
    case "flac":
      args.push(...audioArgs("flac", [], audioFilter));
      break;
    case "wav":
      args.push(...audioArgs("pcm_s16le", [], audioFilter));
      break;
  }

  args.push(outputPath);
  return args;
}

function buildCompressionArgs(
  inputPath: string,
  outputPath: string,
  level: MediaCompressionLevel,
): string[] {
  const preset = compressionPresets[level];
  return [
    ...ffmpegPrefix(inputPath),
    ...mp4Args(preset.crf, preset.audioBitrate),
    outputPath,
  ];
}

function buildTrimArgs(
  inputPath: string,
  outputPath: string,
  format: MediaConvertFormat,
  startSeconds: number,
  endSeconds: number,
): string[] {
  const args = ffmpegPrefix(inputPath, ["-ss", formatSeconds(startSeconds)]);
  args.push("-t", formatSeconds(endSeconds - startSeconds));
  args.push(
    ...(format === "mp4"
      ? mp4Args("23", "192k")
      : format === "webm"
        ? webmArgs()
        : audioEncodingArgs(format)),
  );
  args.push(outputPath);
  return args;
}

function audioEncodingArgs(format: MediaAudioFormat): string[] {
  switch (format) {
    case "mp3":
      return audioArgs("libmp3lame", ["-q:a", "2"]);
    case "m4a":
      return audioArgs("aac", ["-b:a", "192k"]);
    case "opus":
      return audioArgs("libopus", ["-b:a", "128k"]);
    case "flac":
      return audioArgs("flac");
    case "wav":
      return audioArgs("pcm_s16le");
  }
}

function buildRemuxArgs(inputPath: string, outputPath: string): string[] {
  return [
    ...ffmpegPrefix(inputPath),
    "-map",
    "0",
    "-map_metadata",
    "0",
    "-map_chapters",
    "0",
    "-c",
    "copy",
    outputPath,
  ];
}

function buildThumbnailArgs(
  inputPath: string,
  outputPath: string,
  timestampSeconds: number,
  format: MediaThumbnailFormat,
): string[] {
  const codecArgs =
    format === "jpeg" ? ["-c:v", "mjpeg", "-q:v", "2"] : ["-c:v", "png"];

  return [
    ...ffmpegPrefix(inputPath, ["-ss", formatSeconds(timestampSeconds)]),
    "-map",
    "0:V:0",
    "-frames:v",
    "1",
    "-an",
    "-sn",
    "-dn",
    ...codecArgs,
    outputPath,
  ];
}

function buildVideoFilterArgs(
  inputPath: string,
  outputPath: string,
  format: MediaVideoFormat,
  filter: string,
): string[] {
  return [
    ...ffmpegPrefix(inputPath),
    "-vf",
    filter,
    ...(format === "mp4" ? mp4Args("23", "192k") : webmArgs()),
    outputPath,
  ];
}

function buildResizeFilter(width?: number, height?: number): string {
  if (width !== undefined && height !== undefined) {
    return `scale=w=${width}:h=${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`;
  }

  return width !== undefined
    ? `scale=w=${width}:h=-2,setsar=1`
    : `scale=w=-2:h=${height},setsar=1`;
}

function buildCropFilter(crop: {
  left: number;
  top: number;
  width: number;
  height: number;
}): string {
  return `crop=w=${crop.width}:h=${crop.height}:x=${crop.left}:y=${crop.top}:exact=1,setsar=1`;
}

function buildRotateFilter(degrees: number): string {
  if (degrees === 0) {
    return "rotate=angle=0:out_w=iw:out_h=ih,setsar=1";
  }
  if (degrees === 90) {
    return "transpose=clock,setsar=1";
  }
  if (degrees === 180) {
    return "hflip,vflip,setsar=1";
  }
  if (degrees === 270) {
    return "transpose=cclock,setsar=1";
  }

  const angle = `${formatSeconds(degrees)}*PI/180`;
  return `rotate=angle=${angle}:out_w=ceil(rotw(${angle})/2)*2:out_h=ceil(roth(${angle})/2)*2:fillcolor=black,setsar=1`;
}

function ffmpegPrefix(
  inputPath: string,
  inputOptions: readonly string[] = [],
): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-n",
    ...inputOptions,
    "-i",
    inputPath,
  ];
}

function mp4Args(crf: string, audioBitrate: string): string[] {
  return [
    "-map",
    "0:V:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    crf,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    audioBitrate,
    "-movflags",
    "+faststart",
  ];
}

function webmArgs(): string[] {
  return [
    "-map",
    "0:V:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "32",
    "-b:v",
    "0",
    "-row-mt",
    "1",
    "-c:a",
    "libopus",
    "-b:a",
    "128k",
  ];
}

function audioArgs(
  codec: string,
  options: readonly string[] = [],
  filter?: string,
): string[] {
  return [
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    ...(filter ? ["-af", filter] : []),
    "-c:a",
    codec,
    ...options,
  ];
}

function buildAudioTrimFilter(range: SilenceTrimRange): string {
  return `atrim=start=${formatSeconds(range.startSeconds)}:end=${formatSeconds(range.endSeconds)},asetpts=PTS-STARTPTS`;
}

function readAudioDuration(
  inspection: InspectMediaResult,
  operation = "silence trimming",
): number {
  const streamDuration = inspection.streams.find(
    (stream) => stream.type === "audio",
  )?.durationSeconds;
  const duration =
    streamDuration !== undefined && streamDuration > 0
      ? streamDuration
      : inspection.durationSeconds;

  if (duration === undefined || duration <= 0) {
    throw new Error(`${operation} requires media with a known duration`);
  }

  return duration;
}

function parseSilenceIntervals(output: string): SilenceTrimRange[] {
  const intervals: SilenceTrimRange[] = [];
  const eventPattern =
    /silence_(start|end):\s*(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi;
  let currentStart: number | undefined;

  for (const match of output.matchAll(eventPattern)) {
    const value = Number(match[2]);

    if (!Number.isFinite(value)) {
      continue;
    }

    if (match[1]?.toLowerCase() === "start") {
      currentStart = value;
      continue;
    }

    if (currentStart !== undefined && value >= currentStart) {
      intervals.push({ startSeconds: currentStart, endSeconds: value });
      currentStart = undefined;
    }
  }

  return intervals;
}

function findSilenceTrimRange(
  intervals: readonly SilenceTrimRange[],
  durationSeconds: number,
): SilenceTrimRange | undefined {
  const first = intervals[0];
  const last = intervals.at(-1);
  const leadingEnd =
    first && first.startSeconds <= silenceEdgeToleranceSeconds
      ? first.endSeconds
      : 0;
  const trailingStart =
    last && last.endSeconds >= durationSeconds - silenceEdgeToleranceSeconds
      ? last.startSeconds
      : durationSeconds;
  const startSeconds = Math.max(0, leadingEnd - silencePaddingSeconds);
  const endSeconds = Math.min(
    durationSeconds,
    trailingStart + silencePaddingSeconds,
  );

  if (endSeconds - startSeconds < 0.001) {
    throw new Error("media input contains no non-silent audio");
  }

  if (startSeconds === 0 && endSeconds === durationSeconds) {
    return undefined;
  }

  return { startSeconds, endSeconds };
}

function buildSplitRanges(
  durationSeconds: number,
  targetDurationSeconds: number,
  strategy: MediaSplitStrategy,
  searchWindowSeconds: number,
  minimumSilenceSeconds: number,
  silenceIntervals: readonly SilenceTrimRange[],
): SplitRange[] {
  const ranges: SplitRange[] = [];
  let startSeconds = 0;

  while (durationSeconds - startSeconds > targetDurationSeconds + 0.001) {
    if (ranges.length >= maxSplitParts - 1) {
      throw new TypeError(
        `audio split supports at most ${maxSplitParts} parts; increase duration`,
      );
    }

    const targetSeconds = startSeconds + targetDurationSeconds;
    let endSeconds = targetSeconds;

    if (strategy === "silence-before") {
      const earliestCandidate = Math.max(
        startSeconds + targetDurationSeconds / 2,
        targetSeconds - searchWindowSeconds,
      );
      const candidates = silenceIntervals
        .filter(
          (interval) =>
            interval.endSeconds - interval.startSeconds >=
              minimumSilenceSeconds &&
            interval.endSeconds >= earliestCandidate &&
            interval.startSeconds <= targetSeconds,
        )
        .map((interval) =>
          interval.startSeconds <= targetSeconds &&
          interval.endSeconds >= targetSeconds
            ? targetSeconds
            : Math.min(
                targetSeconds,
                Math.max(
                  earliestCandidate,
                  (interval.startSeconds + interval.endSeconds) / 2,
                ),
              ),
        )
        .filter(
          (candidate) =>
            candidate >= earliestCandidate && candidate > startSeconds + 0.001,
        );
      endSeconds =
        candidates.length > 0 ? Math.max(...candidates) : targetSeconds;
    }

    ranges.push({ startSeconds, endSeconds });
    startSeconds = endSeconds;
  }

  ranges.push({ startSeconds, endSeconds: durationSeconds });
  return ranges;
}

function readInputAudioFormat(inputPath: string): MediaAudioFormat {
  const format = extname(inputPath).slice(1).toLowerCase();

  if ((mediaAudioFormats as readonly string[]).includes(format)) {
    return format as MediaAudioFormat;
  }

  throw new TypeError(
    `audio split input must use one of: ${mediaAudioFormats.join(", ")}`,
  );
}

function validateSplitStrategy(value: string): MediaSplitStrategy {
  if (value === "fixed" || value === "silence-before") {
    return value;
  }

  throw new TypeError("audio split strategy must be fixed or silence-before");
}

function validatePositiveDuration(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive number of seconds`);
  }

  return value;
}

function validateSilenceThreshold(value: number): number {
  if (!Number.isFinite(value) || value < -100 || value >= 0) {
    throw new TypeError(
      "audio split silence threshold must be between -100 and 0 dB",
    );
  }

  return value;
}

function resolveSplitOutputDir(
  inputPath: string,
  requestedOutputDir: string | undefined,
): string {
  if (requestedOutputDir !== undefined) {
    const trimmed = requestedOutputDir.trim();

    if (!trimmed) {
      throw new TypeError("audio split output directory must not be empty");
    }

    return resolve(trimmed);
  }

  const input = parse(inputPath);
  return join(input.dir, `${input.name}-parts`);
}

async function ensureOutputDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { recursive: true });
  } catch {
    throw new Error(
      `audio split output directory could not be created: ${path}`,
    );
  }

  const metadata = await stat(path);
  if (!metadata.isDirectory()) {
    throw new Error(`audio split output must be a directory: ${path}`);
  }
}

async function validateSplitTargets(
  paths: readonly string[],
  overwrite: boolean,
): Promise<void> {
  for (const path of paths) {
    const metadata = await readPathMetadata(path);

    if (!metadata) {
      continue;
    }

    if (metadata.isDirectory()) {
      throw new Error(`audio split output target is a directory: ${path}`);
    }

    if (!overwrite) {
      throw new Error(`audio split output already exists: ${path}`);
    }
  }
}

async function commitSplitFiles(
  files: readonly StagedSplitFile[],
  overwrite: boolean,
): Promise<void> {
  if (!overwrite) {
    const committed: string[] = [];

    try {
      for (const file of files) {
        await link(file.temporaryPath, file.outputPath);
        committed.push(file.outputPath);
      }
      return;
    } catch (error) {
      await Promise.all(committed.map((path) => rm(path, { force: true })));

      if (isFileExistsError(error)) {
        throw new Error("an audio split output appeared during processing");
      }
      throw error;
    }
  }

  const backups: Array<{ outputPath: string; backupPath: string }> = [];
  const committed: string[] = [];

  try {
    for (const [index, file] of files.entries()) {
      const metadata = await readPathMetadata(file.outputPath);

      if (!metadata) {
        continue;
      }

      if (metadata.isDirectory()) {
        throw new Error(
          `audio split output target is a directory: ${file.outputPath}`,
        );
      }

      const output = parse(file.outputPath);
      const backupPath = join(
        output.dir,
        `.${output.base}.${randomUUID()}.blip-backup`,
      );
      await rename(file.outputPath, backupPath);
      backups.push({ outputPath: file.outputPath, backupPath });
    }

    for (const file of files) {
      await rename(file.temporaryPath, file.outputPath);
      committed.push(file.outputPath);
    }
  } catch (error) {
    await Promise.all(committed.map((path) => rm(path, { force: true })));
    const restored = await Promise.allSettled(
      backups.map(({ outputPath, backupPath }) =>
        rename(backupPath, outputPath),
      ),
    );

    if (restored.some((result) => result.status === "rejected")) {
      throw new Error(
        "audio split commit failed and previous outputs could not be restored",
        { cause: error },
      );
    }

    throw error;
  }

  const removed = await Promise.allSettled(
    backups.map(({ backupPath }) => rm(backupPath, { force: true })),
  );
  if (removed.some((result) => result.status === "rejected")) {
    throw new Error("audio split outputs committed but backup cleanup failed");
  }
}

async function readPathMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function validateTrimRangeWithinMedia(
  range: SilenceTrimRange,
  inspection: InspectMediaResult,
  format: MediaConvertFormat,
): void {
  const durationSeconds = (mediaAudioFormats as readonly string[]).includes(
    format,
  )
    ? readAudioDuration(inspection, "audio trimming")
    : inspection.durationSeconds;

  if (durationSeconds === undefined) {
    return;
  }

  if (range.startSeconds >= durationSeconds) {
    throw new TypeError("trim start must be before media duration");
  }

  if (range.endSeconds > durationSeconds + 0.05) {
    throw new TypeError("trim end must not exceed media duration");
  }
}

async function validateInput(value: string): Promise<ValidatedInput> {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("media input path must not be empty");
  }

  const path = resolve(trimmed);
  let metadata;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error(`media input file was not found: ${path}`);
  }

  if (!metadata.isFile()) {
    throw new Error(`media input must be a regular file: ${path}`);
  }

  if (metadata.size === 0) {
    throw new Error("media input file is empty");
  }

  return { path, sizeBytes: metadata.size };
}

async function validateOutputFile(
  path: string,
): Promise<{ sizeBytes: number }> {
  let metadata;

  try {
    metadata = await stat(path);
  } catch {
    throw new Error("FFmpeg completed without producing an output file");
  }

  if (!metadata.isFile() || metadata.size === 0) {
    throw new Error("FFmpeg produced an empty output file");
  }

  return { sizeBytes: metadata.size };
}

async function prepareOutput(
  inputPath: string,
  request: {
    outputPath?: string;
    overwrite?: boolean;
    replace?: boolean;
    format: FfmpegOutputFormat;
    operation: FfmpegTransformOperation;
  },
): Promise<PreparedOutput> {
  validateDestination(request);
  const outputPath = resolveOutputPath(inputPath, request);
  validateOutputExtension(outputPath, request.format);

  if (outputPath === inputPath && request.replace !== true) {
    throw new TypeError("use replace to replace the input media file");
  }

  const replaceSamePath = outputPath === inputPath;
  const removeSourceAfterWrite = request.replace === true && !replaceSamePath;

  if (!replaceSamePath && request.overwrite !== true) {
    await ensureDestinationAvailable(outputPath);
  }

  await mkdir(dirname(outputPath), { recursive: true });
  const parts = parse(outputPath);
  const temporaryPath = join(
    parts.dir,
    `.${parts.name}.${randomUUID()}.blip-tmp${parts.ext}`,
  );

  return {
    outputPath,
    temporaryPath,
    replaceSamePath,
    removeSourceAfterWrite,
  };
}

function validateDestination(request: {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
}): void {
  if (request.outputPath !== undefined && request.replace === true) {
    throw new TypeError("media output path cannot be combined with replace");
  }

  if (request.overwrite === true && request.outputPath === undefined) {
    throw new TypeError("media overwrite requires an explicit output path");
  }
}

function resolveOutputPath(
  inputPath: string,
  request: {
    outputPath?: string;
    replace?: boolean;
    format: FfmpegOutputFormat;
    operation: FfmpegTransformOperation;
  },
): string {
  if (request.outputPath !== undefined) {
    const trimmed = request.outputPath.trim();

    if (!trimmed) {
      throw new TypeError("media output path must not be empty");
    }

    return resolve(trimmed);
  }

  const parts = parse(inputPath);
  const extension = extensionForFormat(request.format);

  if (request.replace === true) {
    return extname(inputPath).toLowerCase() === extension
      ? inputPath
      : join(parts.dir, `${parts.name}${extension}`);
  }

  if (request.operation === "compress") {
    return join(parts.dir, `${parts.name}-compressed.mp4`);
  }

  if (request.operation === "trim") {
    return join(parts.dir, `${parts.name}-trimmed${extension}`);
  }

  if (request.operation === "thumbnail") {
    return join(parts.dir, `${parts.name}-thumbnail${extension}`);
  }

  if (request.operation === "resize") {
    return join(parts.dir, `${parts.name}-resized${extension}`);
  }

  if (request.operation === "crop") {
    return join(parts.dir, `${parts.name}-cropped${extension}`);
  }

  if (request.operation === "rotate") {
    return join(parts.dir, `${parts.name}-rotated${extension}`);
  }

  return extname(inputPath).toLowerCase() === extension
    ? join(
        parts.dir,
        `${parts.name}-${request.operation === "remux" ? "remuxed" : "converted"}${extension}`,
      )
    : join(parts.dir, `${parts.name}${extension}`);
}

function validateOutputExtension(
  outputPath: string,
  format: FfmpegOutputFormat,
): void {
  const extension = extname(outputPath).toLowerCase();
  const expected = format === "jpeg" ? [".jpg", ".jpeg"] : [`.${format}`];

  if (!expected.includes(extension)) {
    throw new TypeError(
      `media output extension must match ${format}: ${expected.join(" or ")}`,
    );
  }
}

function extensionForFormat(format: FfmpegOutputFormat): string {
  return format === "jpeg" ? ".jpg" : `.${format}`;
}

async function ensureDestinationAvailable(outputPath: string): Promise<void> {
  try {
    await stat(outputPath);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return;
    }
    throw error;
  }

  throw new Error(`media output file already exists: ${outputPath}`);
}

async function commitOutput(
  prepared: PreparedOutput,
  inputPath: string,
  overwrite: boolean,
): Promise<void> {
  try {
    if (prepared.replaceSamePath || overwrite) {
      await rename(prepared.temporaryPath, prepared.outputPath);
    } else {
      await link(prepared.temporaryPath, prepared.outputPath);
      await rm(prepared.temporaryPath);
    }

    if (prepared.removeSourceAfterWrite) {
      await rm(inputPath);
    }
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(
        `media output file already exists: ${prepared.outputPath}`,
      );
    }
    throw error;
  }
}

function parseProbeResult(
  value: string,
  inputPath: string,
  sizeBytes: number,
  durationMs: number,
): InspectMediaResult {
  let payload: unknown;

  try {
    payload = JSON.parse(value);
  } catch {
    throw new Error("ffprobe returned invalid JSON");
  }

  if (!isRecord(payload) || !isRecord(payload.format)) {
    throw new Error("ffprobe returned an invalid media response");
  }

  if (!Array.isArray(payload.streams) || payload.streams.length === 0) {
    throw new Error("ffprobe found no media streams");
  }

  if (payload.streams.length > maxProbeStreams) {
    throw new Error(`ffprobe returned more than ${maxProbeStreams} streams`);
  }

  const formatNames = readString(payload.format.format_name)
    ?.split(",")
    .map((format) => format.trim())
    .filter(Boolean);

  if (!formatNames || formatNames.length === 0) {
    throw new Error("ffprobe returned no container format");
  }

  const streams = payload.streams.map((stream, index) =>
    parseStream(stream, index),
  );
  const durationSeconds = readNonNegativeNumber(payload.format.duration);
  const bitrate = readNonNegativeInteger(payload.format.bit_rate);
  const formatName = readString(payload.format.format_long_name);

  return {
    provider: "ffmpeg",
    inputPath,
    formats: formatNames,
    ...(formatName ? { formatName } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(bitrate !== undefined ? { bitrate } : {}),
    sizeBytes,
    streams,
    durationMs,
  };
}

function parseStream(value: unknown, fallbackIndex: number): MediaStreamInfo {
  if (!isRecord(value)) {
    throw new Error("ffprobe returned an invalid stream");
  }

  const index = readNonNegativeInteger(value.index) ?? fallbackIndex;
  const type = normalizeStreamType(readString(value.codec_type));
  const codec = readString(value.codec_name) ?? "unknown";
  const profile = readString(value.profile);
  const durationSeconds = readNonNegativeNumber(value.duration);
  const bitrate = readNonNegativeInteger(value.bit_rate);
  const width = readPositiveInteger(value.width);
  const height = readPositiveInteger(value.height);
  const pixelFormat = readString(value.pix_fmt);
  const framesPerSecond = readFrameRate(value.avg_frame_rate);
  const sampleRate = readPositiveInteger(value.sample_rate);
  const channels = readPositiveInteger(value.channels);
  const channelLayout = readString(value.channel_layout);
  const language = isRecord(value.tags)
    ? readString(value.tags.language)
    : undefined;
  const attachedPicture =
    isRecord(value.disposition) && value.disposition.attached_pic === 1;

  return {
    index,
    type,
    codec,
    ...(profile ? { profile } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(bitrate !== undefined ? { bitrate } : {}),
    ...(language ? { language } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(pixelFormat ? { pixelFormat } : {}),
    ...(framesPerSecond !== undefined ? { framesPerSecond } : {}),
    ...(attachedPicture ? { attachedPicture: true } : {}),
    ...(sampleRate !== undefined ? { sampleRate } : {}),
    ...(channels !== undefined ? { channels } : {}),
    ...(channelLayout ? { channelLayout } : {}),
  };
}

function validateRequiredStream(
  inspection: InspectMediaResult,
  format: MediaConvertFormat,
): void {
  if (format === "mp4" || format === "webm") {
    if (!hasVideo(inspection)) {
      throw new TypeError(`${format} conversion requires a video stream`);
    }
    return;
  }

  if (!inspection.streams.some((stream) => stream.type === "audio")) {
    throw new TypeError(`${format} conversion requires an audio stream`);
  }
}

function hasVideo(inspection: InspectMediaResult): boolean {
  return inspection.streams.some(
    (stream) => stream.type === "video" && stream.attachedPicture !== true,
  );
}

function requireVideoStream(
  inspection: InspectMediaResult,
  operation: string,
): MediaStreamInfo {
  const stream = inspection.streams.find(
    (candidate) =>
      candidate.type === "video" && candidate.attachedPicture !== true,
  );

  if (!stream) {
    throw new TypeError(`${operation} requires a video stream`);
  }

  return stream;
}

function validateResizeDimensions(
  width: number | undefined,
  height: number | undefined,
): { width?: number; height?: number } {
  const validatedWidth = validateOptionalEvenPositiveInteger(
    width,
    "media resize width",
  );
  const validatedHeight = validateOptionalEvenPositiveInteger(
    height,
    "media resize height",
  );

  if (validatedWidth === undefined && validatedHeight === undefined) {
    throw new TypeError("media resize requires width or height");
  }

  return { width: validatedWidth, height: validatedHeight };
}

function validateCrop(request: CropMediaRequest): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  return {
    left: validateNonNegativeInteger(request.left, "media crop left"),
    top: validateNonNegativeInteger(request.top, "media crop top"),
    width: validateEvenPositiveInteger(request.width, "media crop width"),
    height: validateEvenPositiveInteger(request.height, "media crop height"),
  };
}

function validateCropBounds(
  crop: { left: number; top: number; width: number; height: number },
  stream: MediaStreamInfo,
): void {
  if (stream.width === undefined || stream.height === undefined) {
    throw new Error("ffprobe returned no video dimensions for media crop");
  }

  if (
    crop.width > stream.width ||
    crop.left > stream.width - crop.width ||
    crop.height > stream.height ||
    crop.top > stream.height - crop.height
  ) {
    throw new TypeError(
      "media crop rectangle must fit within video dimensions",
    );
  }
}

function validateOptionalEvenPositiveInteger(
  value: number | undefined,
  label: string,
): number | undefined {
  return value === undefined
    ? undefined
    : validateEvenPositiveInteger(value, label);
}

function validateEvenPositiveInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0 || value % 2 !== 0) {
    throw new TypeError(`${label} must be a positive even integer`);
  }

  return value;
}

function validateNonNegativeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer`);
  }

  return value;
}

function validateRotationDegrees(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new TypeError(
      "media rotation degrees must be a non-negative finite number",
    );
  }

  return ((value % 360) + 360) % 360;
}

function validateConvertFormat(value: string): MediaConvertFormat {
  if ((mediaConvertFormats as readonly string[]).includes(value)) {
    return value as MediaConvertFormat;
  }

  throw new TypeError(
    `media format must be one of: ${mediaConvertFormats.join(", ")}`,
  );
}

function validateCompressionLevel(value: string): MediaCompressionLevel {
  if ((mediaCompressionLevels as readonly string[]).includes(value)) {
    return value as MediaCompressionLevel;
  }

  throw new TypeError(
    `media compression level must be one of: ${mediaCompressionLevels.join(", ")}`,
  );
}

function validateVideoFormat(value: string): MediaVideoFormat {
  if ((mediaVideoFormats as readonly string[]).includes(value)) {
    return value as MediaVideoFormat;
  }

  throw new TypeError(
    `media video format must be one of: ${mediaVideoFormats.join(", ")}`,
  );
}

function validateRemuxFormat(value: string): MediaRemuxFormat {
  if ((mediaRemuxFormats as readonly string[]).includes(value)) {
    return value as MediaRemuxFormat;
  }

  throw new TypeError(
    `media remux format must be one of: ${mediaRemuxFormats.join(", ")}`,
  );
}

function validateThumbnailFormat(value: string): MediaThumbnailFormat {
  if ((mediaThumbnailFormats as readonly string[]).includes(value)) {
    return value as MediaThumbnailFormat;
  }

  throw new TypeError(
    `media thumbnail format must be one of: ${mediaThumbnailFormats.join(", ")}`,
  );
}

function validateTrimRange(
  startSeconds: number,
  endSeconds: number,
): { startSeconds: number; endSeconds: number } {
  const start = validateTimestamp(startSeconds, "trim start");
  const end = validateTimestamp(endSeconds, "trim end");

  if (end - start < 0.001) {
    throw new TypeError("media trim end must be after start");
  }

  return { startSeconds: start, endSeconds: end };
}

function validateTimestamp(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative number of seconds`);
  }

  return value;
}

function validateTimestampWithinMedia(
  timestampSeconds: number,
  inspection: InspectMediaResult,
  label: string,
): void {
  if (
    inspection.durationSeconds !== undefined &&
    timestampSeconds >= inspection.durationSeconds
  ) {
    throw new TypeError(`${label} must be before media duration`);
  }
}

function validateRemuxStreams(
  input: InspectMediaResult,
  output: InspectMediaResult,
): void {
  const inputStreams = input.streams.map(streamIdentity);
  const outputStreams = output.streams.map(streamIdentity);

  if (
    inputStreams.length !== outputStreams.length ||
    inputStreams.some((stream, index) => stream !== outputStreams[index])
  ) {
    throw new Error("FFmpeg remux did not preserve every input stream");
  }
}

function streamIdentity(stream: MediaStreamInfo): string {
  return `${stream.type}:${stream.codec}`;
}

function formatSeconds(value: number): string {
  return value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

function normalizeStreamType(
  value: string | undefined,
): MediaStreamInfo["type"] {
  switch (value) {
    case "video":
    case "audio":
    case "subtitle":
    case "data":
    case "attachment":
      return value;
    default:
      return "unknown";
  }
}

function readFrameRate(value: unknown): number | undefined {
  const text = readString(value);
  if (!text) {
    return undefined;
  }

  const [numeratorText, denominatorText] = text.split("/");
  const numerator = Number(numeratorText);
  const denominator = Number(denominatorText);

  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator < 0 ||
    denominator <= 0
  ) {
    return undefined;
  }

  return numerator / denominator;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readNonNegativeNumber(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number(readString(value));
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function readNonNegativeInteger(value: unknown): number | undefined {
  const number = readNonNegativeNumber(value);
  return number !== undefined && Number.isSafeInteger(number)
    ? number
    : undefined;
}

function readPositiveInteger(value: unknown): number | undefined {
  const number = readNonNegativeInteger(value);
  return number !== undefined && number > 0 ? number : undefined;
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

function isFileNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
