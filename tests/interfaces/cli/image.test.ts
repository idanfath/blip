import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  createDefaultImageOutputPath,
  formatImageGenerationJson,
  formatImageInspection,
  parseImageCommand,
} from "@src/interfaces/cli/commands/image.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseImageCommand", () => {
  test("keeps image option errors and destination validation in order", () => {
    expect(() =>
      parseImageCommand(["convert", "photo.jpg", "--force"]),
    ).toThrow("image convert requires --to");
    expect(() =>
      parseImageCommand(["resize", "photo.jpg", "--quality"]),
    ).toThrow("unknown option: --quality");
    expect(() =>
      parseImageCommand(["resize", "photo.jpg", "--width", "--force"]),
    ).toThrow("--width requires a value");
    expect(
      parseImageCommand([
        "resize",
        "photo.jpg",
        "--width",
        "4",
        "--force",
        "--out",
        "copy.jpg",
        "--width",
        "7",
      ]),
    ).toEqual({
      operation: "resize",
      inputPath: "photo.jpg",
      width: 7,
      height: undefined,
      fit: undefined,
      outputPath: "copy.jpg",
      overwrite: true,
      replace: false,
    });
  });

  test("parses image generation under the image command", () => {
    expect(
      parseImageCommand([
        "generate",
        "a small red cabin",
        "--model",
        "vertex/gemini-3-pro-image",
        "--aspect",
        "16:9",
        "--out",
        "storage/images/cabin.png",
        "--force",
        "--json",
      ]),
    ).toEqual({
      operation: "generate",
      prompt: "a small red cabin",
      model: "vertex/gemini-3-pro-image",
      aspectRatio: "16:9",
      imagePaths: [],
      outputPath: "storage/images/cabin.png",
      overwrite: true,
      json: true,
    });
  });

  test("parses every Sharp image operation", () => {
    expect(
      parseImageCommand([
        "compress",
        "photo.jpg",
        "--quality",
        "72",
        "--replace",
      ]),
    ).toEqual({
      operation: "compress",
      inputPath: "photo.jpg",
      quality: 72,
      outputPath: undefined,
      overwrite: false,
      replace: true,
    });

    expect(
      parseImageCommand([
        "convert",
        "photo.png",
        "--to",
        "jpg",
        "--quality",
        "85",
      ]),
    ).toEqual({
      operation: "convert",
      inputPath: "photo.png",
      format: "jpeg",
      quality: 85,
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });

    expect(parseImageCommand(["convert", "photo.jpg", "--to", "heic"])).toEqual(
      {
        operation: "convert",
        inputPath: "photo.jpg",
        format: "heic",
        quality: undefined,
        outputPath: undefined,
        overwrite: false,
        replace: false,
      },
    );

    expect(
      parseImageCommand([
        "resize",
        "photo.jpg",
        "--width",
        "1280",
        "--height",
        "720",
        "--fit",
        "contain",
      ]),
    ).toEqual({
      operation: "resize",
      inputPath: "photo.jpg",
      width: 1280,
      height: 720,
      fit: "contain",
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });

    expect(
      parseImageCommand([
        "crop",
        "photo.jpg",
        "--left",
        "10",
        "--top",
        "20",
        "--width",
        "300",
        "--height",
        "200",
      ]),
    ).toEqual({
      operation: "crop",
      inputPath: "photo.jpg",
      left: 10,
      top: 20,
      width: 300,
      height: 200,
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });

    expect(
      parseImageCommand(["rotate", "photo.jpg", "--degrees", "-45"]),
    ).toEqual({
      operation: "rotate",
      inputPath: "photo.jpg",
      degrees: -45,
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });

    expect(
      parseImageCommand([
        "rmbg",
        "portrait.jpg",
        "--provider",
        "rembg",
        "--model",
        "birefnet-portrait",
        "--out",
        "portrait-cutout.png",
        "--force",
      ]),
    ).toEqual({
      operation: "rmbg",
      inputPath: "portrait.jpg",
      provider: "rembg",
      model: "birefnet-portrait",
      outputPath: "portrait-cutout.png",
      overwrite: true,
      replace: false,
    });

    expect(
      parseImageCommand(["rmbg", "portrait.jpg", "--provider", "removebg"]),
    ).toEqual({
      operation: "rmbg",
      inputPath: "portrait.jpg",
      provider: "removebg",
      model: undefined,
      outputPath: undefined,
      overwrite: false,
      replace: false,
    });

    expect(parseImageCommand(["inspect", "photo.webp", "--json"])).toEqual({
      operation: "inspect",
      inputPath: "photo.webp",
      json: true,
    });
  });

  test("enforces output and operation-specific constraints", () => {
    expect(() => parseImageCommand([])).toThrow(CliUsageError);
    expect(() => parseImageCommand(["unknown"])).toThrow(CliUsageError);
    expect(() =>
      parseImageCommand(["compress", "photo.jpg", "--force"]),
    ).toThrow("--force requires --out");
    expect(() =>
      parseImageCommand([
        "compress",
        "photo.jpg",
        "--out",
        "copy.jpg",
        "--replace",
      ]),
    ).toThrow("--out cannot be combined with --replace");
    expect(() => parseImageCommand(["convert", "photo.jpg"])).toThrow(
      "image convert requires --to",
    );
    expect(() =>
      parseImageCommand(["compress", "photo.jpg", "--quality", "101"]),
    ).toThrow("--quality must be an integer from 1 to 100");
    expect(() =>
      parseImageCommand([
        "rmbg",
        "photo.jpg",
        "--provider",
        "removebg",
        "--model",
        "u2net",
      ]),
    ).toThrow("--model requires --provider rembg");
    expect(() =>
      parseImageCommand(["rmbg", "photo.jpg", "--provider", "unknown"]),
    ).toThrow("--provider must be one of: rembg, removebg");
    expect(() => parseImageCommand(["resize", "photo.jpg"])).toThrow(
      "image resize requires --width or --height",
    );
    expect(() =>
      parseImageCommand(["crop", "photo.jpg", "--left", "0"]),
    ).toThrow("image crop requires --left, --top, --width, and --height");
    expect(() => parseImageCommand(["rotate", "photo.jpg"])).toThrow(
      "image rotate requires --degrees",
    );
    expect(() =>
      parseImageCommand(["rmbg", "photo.jpg", "--model", "not-a-model"]),
    ).toThrow("--model must be one of");
    expect(() =>
      parseImageCommand(["rmbg", "photo.jpg", "--replace", "--out", "x.png"]),
    ).toThrow("--out cannot be combined with --replace");
  });
});

describe("image command output", () => {
  test("creates deterministic generation output paths", () => {
    expect(createDefaultImageOutputPath("storage/images", 123)).toBe(
      resolve("storage/images/image-123.png"),
    );
  });

  test("formats generation JSON without image bytes", () => {
    expect(
      formatImageGenerationJson({
        provider: "vertex",
        model: "vertex/gemini-3.1-flash-image",
        prompt: "a blue circle",
        aspectRatio: "1:1",
        inputImageCount: 0,
        image: new Blob([Uint8Array.of(1)], { type: "image/png" }),
        contentType: "image/png",
        outputPath: "/tmp/image.png",
        durationMs: 250,
      }),
    ).toContain('"provider": "vertex"');
  });

  test("formats human-readable image inspection", () => {
    expect(
      formatImageInspection({
        provider: "sharp",
        inputPath: "/tmp/photo.webp",
        format: "webp",
        width: 800,
        height: 600,
        channels: 4,
        colorSpace: "srgb",
        hasAlpha: true,
        sizeBytes: 1536,
      }),
    ).toBe(
      "Format: webp\nDimensions: 800 x 600\nSize: 1.5 KiB\nChannels: 4\nColor space: srgb\nAlpha: yes\n",
    );
  });
});
