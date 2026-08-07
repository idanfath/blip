import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import {
  createDefaultImageOutputPath,
  formatImageGenerationJson,
  parseGenerateCommand,
} from "@src/interfaces/cli/commands/image.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseGenerateCommand", () => {
  test("parses text-only image generation options", () => {
    expect(
      parseGenerateCommand([
        "image",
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
      operation: "image",
      prompt: "a small red cabin",
      model: "vertex/gemini-3-pro-image",
      aspectRatio: "16:9",
      imagePaths: [],
      outputPath: "storage/images/cabin.png",
      overwrite: true,
      json: true,
    });
  });

  test("parses repeated reference images", () => {
    expect(
      parseGenerateCommand([
        "image",
        "combine both references",
        "--image",
        "subject.png",
        "--image",
        "setting.webp",
      ]),
    ).toEqual({
      operation: "image",
      prompt: "combine both references",
      model: undefined,
      aspectRatio: undefined,
      imagePaths: ["subject.png", "setting.webp"],
      outputPath: undefined,
      overwrite: false,
      json: false,
    });
  });

  test("defaults optional generation values", () => {
    expect(parseGenerateCommand(["image", "a blue circle"])).toEqual({
      operation: "image",
      prompt: "a blue circle",
      model: undefined,
      aspectRatio: undefined,
      imagePaths: [],
      outputPath: undefined,
      overwrite: false,
      json: false,
    });
  });

  test("rejects invalid generation types and options", () => {
    expect(() => parseGenerateCommand([])).toThrow(CliUsageError);
    expect(() => parseGenerateCommand(["video", "hello"])).toThrow(
      CliUsageError,
    );
    expect(() => parseGenerateCommand(["image"])).toThrow(CliUsageError);
    expect(() =>
      parseGenerateCommand([
        "image",
        "hello",
        "--model",
        "vertex/unknown",
      ]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseGenerateCommand(["image", "hello", "--aspect", "10:7"]),
    ).toThrow(CliUsageError);
    expect(() =>
      parseGenerateCommand([
        "image",
        "hello",
        "--aspect",
        "1:1",
        "--image",
        "reference.png",
      ]),
    ).toThrow("--aspect cannot be combined with --image");
    expect(() =>
      parseGenerateCommand(["image", "hello", "--force"]),
    ).toThrow(CliUsageError);
  });
});

describe("image command output", () => {
  test("creates deterministic default output paths", () => {
    expect(createDefaultImageOutputPath("storage/images", 123)).toBe(
      resolve("storage/images/image-123.png"),
    );
  });

  test("formats normalized JSON without image bytes", () => {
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
    ).toBe(
      `${JSON.stringify(
        {
          provider: "vertex",
          model: "vertex/gemini-3.1-flash-image",
          prompt: "a blue circle",
          aspectRatio: "1:1",
          inputImageCount: 0,
          contentType: "image/png",
          outputPath: "/tmp/image.png",
          durationMs: 250,
        },
        null,
        2,
      )}\n`,
    );
  });
});
