import { describe, expect, test } from "bun:test";

import {
  formatMediaInspection,
  formatMediaInspectionJson,
  parseAudioCommand,
  parseMediaTimestamp,
  parseVideoCommand,
} from "@src/interfaces/cli/commands/media.ts";

describe("audio and video commands", () => {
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
      parseAudioCommand(["convert", "clip.mp4", "--to", "mp3"]),
    ).toMatchObject({ operation: "convert", format: "mp3" });
    expect(() =>
      parseVideoCommand(["convert", "clip.mp4", "--to", "mp3"]),
    ).toThrow("mp4, webm");
    expect(() =>
      parseAudioCommand(["convert", "song.wav", "--to", "mp4"]),
    ).toThrow("mp3, m4a, opus, flac, wav");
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
    expect(parseMediaTimestamp("55")).toBe(55);
    expect(parseMediaTimestamp("01:30.5")).toBe(90.5);
    expect(parseMediaTimestamp("12:03:45")).toBe(43_425);
    expect(() => parseMediaTimestamp("00:60:00")).toThrow(
      "seconds or [HH:]MM:SS",
    );
  });

  test("rejects invalid domain operations and options", () => {
    expect(() => parseVideoCommand([])).toThrow("video operation is required");
    expect(() => parseAudioCommand([])).toThrow("audio operation is required");
    expect(() => parseAudioCommand(["compress", "song.wav"])).toThrow(
      "unknown audio operation",
    );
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
      parseVideoCommand([
        "trim",
        "clip.mp4",
        "--start",
        "2",
        "--end",
        "1",
      ]),
    ).toThrow("--end must be after --start");
    expect(() => parseVideoCommand(["remux", "clip.mkv"])).toThrow(
      "video remux requires --to",
    );
    expect(() =>
      parseVideoCommand([
        "thumbnail",
        "clip.mp4",
        "--at",
        "1",
        "--replace",
      ]),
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
