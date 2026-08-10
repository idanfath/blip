import { describe, expect, test } from "bun:test";

import {
  formatMediaInspection,
  formatMediaInspectionJson,
  parseMediaCommand,
  parseMediaTimestamp,
} from "@src/interfaces/cli/commands/media.ts";

describe("parseMediaCommand", () => {
  test("parses media inspection", () => {
    expect(parseMediaCommand(["inspect", "clip.mp4", "--json"])).toEqual({
      operation: "inspect",
      inputPath: "clip.mp4",
      json: true,
    });
  });

  test("parses conversion and destination safety options", () => {
    expect(
      parseMediaCommand([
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

  test("parses video compression levels", () => {
    expect(
      parseMediaCommand([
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
    expect(parseMediaCommand(["compress", "clip.mp4"])).toMatchObject({
      level: "balanced",
    });
  });

  test("parses trim, remux, and thumbnail operations", () => {
    expect(
      parseMediaCommand([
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
    expect(parseMediaCommand(["remux", "clip.mkv", "--to", "mp4"])).toEqual({
      operation: "remux",
      inputPath: "clip.mkv",
      format: "mp4",
      overwrite: false,
      replace: false,
    });
    expect(
      parseMediaCommand([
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

  test("parses supported timestamp forms", () => {
    expect(parseMediaTimestamp("55")).toBe(55);
    expect(parseMediaTimestamp("01:30.5")).toBe(90.5);
    expect(parseMediaTimestamp("12:03:45")).toBe(43_425);
    expect(() => parseMediaTimestamp("00:60:00")).toThrow(
      "seconds or [HH:]MM:SS",
    );
  });

  test("rejects invalid operations, formats, levels, and destinations", () => {
    expect(() => parseMediaCommand([])).toThrow("media operation is required");
    expect(() => parseMediaCommand(["convert", "clip.mkv"])).toThrow(
      "media convert requires --to",
    );
    expect(() =>
      parseMediaCommand(["convert", "clip.mkv", "--to", "avi"]),
    ).toThrow("--to must be one of");
    expect(() =>
      parseMediaCommand(["compress", "clip.mp4", "--level", "maximum"]),
    ).toThrow("--level must be one of");
    expect(() =>
      parseMediaCommand([
        "compress",
        "clip.mp4",
        "--out",
        "small.mp4",
        "--replace",
      ]),
    ).toThrow("--out cannot be combined with --replace");
    expect(() =>
      parseMediaCommand(["compress", "clip.mp4", "--force"]),
    ).toThrow("--force requires --out");
    expect(() =>
      parseMediaCommand([
        "trim",
        "clip.mp4",
        "--start",
        "2",
        "--end",
        "1",
      ]),
    ).toThrow("--end must be after --start");
    expect(() => parseMediaCommand(["remux", "clip.mkv"])).toThrow(
      "media remux requires --to",
    );
    expect(() =>
      parseMediaCommand(["thumbnail", "clip.mp4", "--at", "1", "--replace"]),
    ).toThrow("--replace is not supported for thumbnails");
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
