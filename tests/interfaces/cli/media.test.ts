import { describe, expect, test } from "bun:test";

import {
  createDefaultVideoOutputPath,
  formatMediaInspection,
  formatMediaInspectionJson,
  formatVideoGenerationJson,
  parseAudioCommand,
  parseMediaTimestamp,
  parseVideoCommand,
} from "@src/interfaces/cli/commands/media.ts";

describe("audio and video commands", () => {
  test("preserves media destination errors and format normalization", () => {
    expect(() => parseVideoCommand(["convert", "clip.mp4", "--force"])).toThrow(
      "--force requires --out",
    );
    expect(() =>
      parseVideoCommand(["resize", "clip.mp4", "--quality"]),
    ).toThrow("--quality requires a value");
    expect(
      parseVideoCommand(["thumbnail", "clip.mp4", "--at", "0", "--to", "PNG"]),
    ).toStrictEqual({
      operation: "thumbnail",
      inputPath: "clip.mp4",
      timestampSeconds: 0,
      format: "png",
      outputPath: undefined,
      overwrite: false,
    });
    expect(() =>
      parseAudioCommand([
        "split",
        "song.wav",
        "--duration",
        "1m",
        "--strategy",
        "FIXED",
      ]),
    ).toThrow("--strategy must be one of: fixed, silence-before");
  });

  test("parses video generation with Veo aliases", () => {
    expect(
      parseVideoCommand([
        "generate",
        "Vertical city timelapse",
        "--model",
        "vertex/veo-3.1-lite",
        "--seconds",
        "8",
        "--aspect",
        "9:16",
        "--out",
        "city.mp4",
        "--force",
        "--json",
      ]),
    ).toEqual({
      operation: "generate",
      prompt: "Vertical city timelapse",
      model: "vertex/veo-3.1-lite",
      seconds: 8,
      aspectRatio: "9:16",
      outputPath: "city.mp4",
      overwrite: true,
      json: true,
    });

    expect(parseVideoCommand(["generate", "Waves at sunset"])).toEqual({
      operation: "generate",
      prompt: "Waves at sunset",
      model: undefined,
      seconds: 4,
      aspectRatio: "16:9",
      outputPath: undefined,
      overwrite: false,
      json: false,
    });
  });

  test("parses inspection in both namespaces", () => {
    expect(parseVideoCommand(["inspect", "clip.mp4", "--json"])).toEqual({
      operation: "inspect",
      inputPath: "clip.mp4",
      json: true,
    });
    expect(parseAudioCommand(["inspect", "song.flac"])).toEqual({
      operation: "inspect",
      inputPath: "song.flac",
      json: false,
    });
  });

  test("parses video conversion and destination safety options", () => {
    expect(
      parseVideoCommand([
        "convert",
        "clip.mkv",
        "--to",
        "webm",
        "--out",
        "result.webm",
        "--force",
      ]),
    ).toEqual({
      operation: "convert",
      inputPath: "clip.mkv",
      format: "webm",
      trimSilence: false,
      outputPath: "result.webm",
      overwrite: true,
      replace: false,
    });
  });

  test("separates video and audio conversion formats", () => {
    expect(
      parseVideoCommand(["convert", "clip.mkv", "--to", "mp4"]),
    ).toMatchObject({ operation: "convert", format: "mp4" });
    expect(
      parseAudioCommand([
        "convert",
        "clip.mp4",
        "--to",
        "wav",
        "--trim-silence",
      ]),
    ).toMatchObject({
      operation: "convert",
      format: "wav",
      trimSilence: true,
    });
    expect(() =>
      parseVideoCommand(["convert", "clip.mp4", "--to", "mp3"]),
    ).toThrow("mp4, webm");
    expect(() =>
      parseAudioCommand(["convert", "song.wav", "--to", "mp4"]),
    ).toThrow("mp3, m4a, opus, flac, wav");
    expect(() =>
      parseVideoCommand([
        "convert",
        "clip.mp4",
        "--to",
        "mp4",
        "--trim-silence",
      ]),
    ).toThrow("supported only by audio convert");
  });

  test("parses video compression levels", () => {
    expect(
      parseVideoCommand([
        "compress",
        "clip.mov",
        "--level",
        "strong",
        "--replace",
      ]),
    ).toEqual({
      operation: "compress",
      inputPath: "clip.mov",
      level: "strong",
      overwrite: false,
      replace: true,
    });
    expect(parseVideoCommand(["compress", "clip.mp4"])).toMatchObject({
      level: "balanced",
    });
  });

  test("parses trim, shared remux, and thumbnail operations", () => {
    expect(
      parseVideoCommand([
        "trim",
        "clip.mkv",
        "--start",
        "00:01:20.5",
        "--end",
        "00:02:10",
        "--to",
        "webm",
      ]),
    ).toEqual({
      operation: "trim",
      inputPath: "clip.mkv",
      startSeconds: 80.5,
      endSeconds: 130,
      format: "webm",
      overwrite: false,
      replace: false,
    });
    expect(parseVideoCommand(["remux", "clip.mkv", "--to", "mp4"])).toEqual({
      operation: "remux",
      inputPath: "clip.mkv",
      format: "mp4",
      overwrite: false,
      replace: false,
    });
    expect(
      parseAudioCommand(["remux", "song.webm", "--to", "mkv"]),
    ).toMatchObject({ operation: "remux", format: "mkv" });
    expect(
      parseAudioCommand([
        "trim",
        "speech.wav",
        "--start",
        "30s",
        "--end",
        "20m",
        "--to",
        "flac",
      ]),
    ).toEqual({
      operation: "trim",
      inputPath: "speech.wav",
      startSeconds: 30,
      endSeconds: 1200,
      format: "flac",
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });
    expect(
      parseVideoCommand([
        "thumbnail",
        "clip.mp4",
        "--at",
        "15.25",
        "--to",
        "png",
      ]),
    ).toEqual({
      operation: "thumbnail",
      inputPath: "clip.mp4",
      timestampSeconds: 15.25,
      format: "png",
      overwrite: false,
    });
  });

  test("parses video resize, crop, and rotate operations", () => {
    expect(
      parseVideoCommand([
        "resize",
        "clip.mp4",
        "--width",
        "1280",
        "--to",
        "webm",
      ]),
    ).toEqual({
      operation: "resize",
      inputPath: "clip.mp4",
      width: 1280,
      height: undefined,
      format: "webm",
      overwrite: false,
      replace: false,
    });
    expect(
      parseVideoCommand([
        "crop",
        "clip.mp4",
        "--left",
        "10",
        "--top",
        "20",
        "--width",
        "640",
        "--height",
        "360",
      ]),
    ).toEqual({
      operation: "crop",
      inputPath: "clip.mp4",
      left: 10,
      top: 20,
      width: 640,
      height: 360,
      format: "mp4",
      overwrite: false,
      replace: false,
    });
    expect(
      parseVideoCommand([
        "rotate",
        "clip.mp4",
        "--degrees",
        "45.5",
        "--replace",
      ]),
    ).toEqual({
      operation: "rotate",
      inputPath: "clip.mp4",
      degrees: 45.5,
      format: "mp4",
      overwrite: false,
      replace: true,
    });
  });

  test("parses supported timestamp forms", () => {
    const huge = "9".repeat(310);
    expect(() => parseMediaTimestamp(`${huge}h`)).toThrow("timestamp");
    expect(() => parseMediaTimestamp(`${huge}:00:00`)).toThrow("timestamp");
    expect(parseMediaTimestamp("55")).toBe(55);
    expect(parseMediaTimestamp("700ms")).toBeCloseTo(0.7);
    expect(parseMediaTimestamp("20m")).toBe(1200);
    expect(parseMediaTimestamp("01:30.5")).toBe(90.5);
    expect(parseMediaTimestamp("12:03:45")).toBe(43_425);
    expect(() => parseMediaTimestamp("00:60:00")).toThrow(
      "seconds, a duration suffix, or [HH:]MM:SS",
    );
  });

  test("parses fixed and silence-aware audio splitting", () => {
    expect(
      parseAudioCommand(["split", "speech.flac", "--duration", "20m"]),
    ).toEqual({
      operation: "split",
      inputPath: "speech.flac",
      targetDurationSeconds: 1200,
      strategy: "fixed",
      searchWindowSeconds: 90,
      minimumSilenceSeconds: 0.7,
      silenceThresholdDb: -50,
      outputDir: undefined,
      overwrite: false,
      json: false,
    });
    expect(
      parseAudioCommand([
        "split",
        "speech.flac",
        "--duration",
        "20m",
        "--strategy",
        "silence-before",
        "--search-window",
        "2m",
        "--min-silence",
        "500ms",
        "--silence-threshold",
        "-45",
        "--out-dir",
        "chunks",
        "--force",
        "--json",
      ]),
    ).toEqual({
      operation: "split",
      inputPath: "speech.flac",
      targetDurationSeconds: 1200,
      strategy: "silence-before",
      searchWindowSeconds: 120,
      minimumSilenceSeconds: 0.5,
      silenceThresholdDb: -45,
      outputDir: "chunks",
      overwrite: true,
      json: true,
    });
  });

  test("rejects invalid domain operations and options", () => {
    expect(() => parseVideoCommand([])).toThrow("video operation is required");
    expect(() => parseAudioCommand([])).toThrow("audio operation is required");
    expect(() => parseAudioCommand(["compress", "song.wav"])).toThrow(
      "unknown audio operation",
    );
    expect(() => parseVideoCommand(["generate"])).toThrow(
      "video generation prompt is required",
    );
    expect(() =>
      parseVideoCommand(["generate", "clip", "--model", "vertex/veo-unknown"]),
    ).toThrow("--model must be one of");
    expect(() =>
      parseVideoCommand(["generate", "clip", "--seconds", "5"]),
    ).toThrow("--seconds must be one of");
    expect(() =>
      parseVideoCommand(["generate", "clip", "--aspect", "1:1"]),
    ).toThrow("--aspect must be one of");
    expect(() => parseVideoCommand(["convert", "clip.mkv"])).toThrow(
      "video convert requires --to",
    );
    expect(() =>
      parseVideoCommand(["compress", "clip.mp4", "--level", "maximum"]),
    ).toThrow("--level must be one of");
    expect(() =>
      parseVideoCommand([
        "compress",
        "clip.mp4",
        "--out",
        "small.mp4",
        "--replace",
      ]),
    ).toThrow("--out cannot be combined with --replace");
    expect(() =>
      parseVideoCommand(["compress", "clip.mp4", "--force"]),
    ).toThrow("--force requires --out");
    expect(() =>
      parseVideoCommand(["trim", "clip.mp4", "--start", "2", "--end", "1"]),
    ).toThrow("--end must be after --start");
    expect(() => parseVideoCommand(["remux", "clip.mkv"])).toThrow(
      "video remux requires --to",
    );
    expect(() =>
      parseVideoCommand(["thumbnail", "clip.mp4", "--at", "1", "--replace"]),
    ).toThrow("--replace is not supported for thumbnails");
    expect(() => parseVideoCommand(["resize", "clip.mp4"])).toThrow(
      "requires --width or --height",
    );
    expect(() =>
      parseVideoCommand(["resize", "clip.mp4", "--width", "1279"]),
    ).toThrow("positive even integer");
    expect(() =>
      parseVideoCommand([
        "crop",
        "clip.mp4",
        "--left",
        "0",
        "--top",
        "0",
        "--width",
        "320",
      ]),
    ).toThrow("requires --left, --top, --width, and --height");
    expect(() =>
      parseVideoCommand(["rotate", "clip.mp4", "--degrees", "nope"]),
    ).toThrow("non-negative finite number");
    expect(() => parseAudioCommand(["resize", "song.wav"])).toThrow(
      "unknown audio operation",
    );
    expect(() =>
      parseAudioCommand(["trim", "song.wav", "--start", "0", "--end", "1"]),
    ).toThrow("audio trim requires --to");
    expect(() => parseAudioCommand(["split", "song.wav"])).toThrow(
      "audio split requires --duration",
    );
    expect(() =>
      parseAudioCommand([
        "split",
        "song.wav",
        "--duration",
        "1m",
        "--strategy",
        "nearest",
      ]),
    ).toThrow("fixed, silence-before");
  });
});

describe("video generation formatting", () => {
  test("formats generation metadata without video bytes", () => {
    const result = {
      provider: "vertex" as const,
      model: "vertex/veo-3.1-fast" as const,
      prompt: "Waves at sunset",
      seconds: 4 as const,
      aspectRatio: "16:9" as const,
      video: new Blob(["video"], { type: "video/mp4" }),
      contentType: "video/mp4" as const,
      outputPath: "/tmp/video.mp4",
      durationMs: 20_000,
    };

    expect(JSON.parse(formatVideoGenerationJson(result))).toEqual({
      provider: "vertex",
      model: "vertex/veo-3.1-fast",
      prompt: "Waves at sunset",
      seconds: 4,
      aspectRatio: "16:9",
      contentType: "video/mp4",
      outputPath: "/tmp/video.mp4",
      durationMs: 20_000,
    });
    expect(createDefaultVideoOutputPath("storage/video", 123)).toEndWith(
      "storage/video/video-123.mp4",
    );
  });
});

describe("media inspection formatting", () => {
  const result = {
    provider: "ffmpeg" as const,
    inputPath: "/tmp/clip.mp4",
    formats: ["mov", "mp4"],
    formatName: "QuickTime / MOV",
    durationSeconds: 5,
    bitrate: 1_250_000,
    sizeBytes: 1_048_576,
    streams: [
      {
        index: 0,
        type: "video" as const,
        codec: "h264",
        width: 1280,
        height: 720,
        framesPerSecond: 30,
      },
      {
        index: 1,
        type: "audio" as const,
        codec: "aac",
        sampleRate: 48000,
        channels: 2,
      },
    ],
    durationMs: 10,
  };

  test("formats readable inspection output", () => {
    const output = formatMediaInspection(result);
    expect(output).toContain("Format: mov, mp4");
    expect(output).toContain("Size: 1.0 MB");
    expect(output).toContain("#0 | video | h264 | 1280x720 | 30 fps");
    expect(output).toContain("#1 | audio | aac | 48000 Hz | 2 channels");
  });

  test("formats normalized JSON", () => {
    expect(JSON.parse(formatMediaInspectionJson(result))).toEqual(result);
  });
});
