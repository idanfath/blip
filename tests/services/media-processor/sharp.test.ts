import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

import { SharpProvider } from "@src/services/media-processor/index.ts";

describe("SharpProvider", () => {
  let directory = "";
  let inputPath = "";

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "blip-sharp-"));
    inputPath = join(directory, "photo.jpg");
    await sharp({
      create: {
        width: 20,
        height: 10,
        channels: 3,
        background: { r: 20, g: 100, b: 180 },
      },
    })
      .jpeg({ quality: 95 })
      .toFile(inputPath);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  test("compresses to a derived sibling and refuses accidental overwrite", async () => {
    const provider = new SharpProvider();
    const result = await provider.compress({ inputPath, quality: 70 });

    expect(result.operation).toBe("compress");
    expect(result.outputPath).toBe(join(directory, "photo-compressed.jpg"));
    expect(result.format).toBe("jpeg");
    expect(result.width).toBe(20);
    expect(result.height).toBe(10);
    expect((await stat(result.outputPath)).isFile()).toBe(true);

    await expect(provider.compress({ inputPath, quality: 70 })).rejects.toThrow(
      "image output file already exists",
    );
  });

  test("supports explicit output overwrite only when requested", async () => {
    const provider = new SharpProvider();
    const outputPath = join(directory, "custom.jpg");

    await provider.compress({ inputPath, outputPath });
    const first = await readFile(outputPath);
    await expect(provider.compress({ inputPath, outputPath })).rejects.toThrow(
      "image output file already exists",
    );
    await provider.compress({
      inputPath,
      outputPath,
      overwrite: true,
      quality: 60,
    });
    const second = await readFile(outputPath);

    expect(second.byteLength).toBeGreaterThan(0);
    expect(Buffer.compare(first, second)).not.toBe(0);
  });

  test("replaces the input image only after the transform succeeds", async () => {
    const provider = new SharpProvider();
    await chmod(inputPath, 0o600);
    const before = await readFile(inputPath);
    const result = await provider.compress({
      inputPath,
      quality: 55,
      replace: true,
    });
    const after = await readFile(inputPath);

    expect(result.outputPath).toBe(inputPath);
    expect((await stat(inputPath)).mode & 0o777).toBe(0o600);
    expect(after.byteLength).toBeGreaterThan(0);
    expect(Buffer.compare(before, after)).not.toBe(0);
  });

  test("converts formats and replace removes the old source", async () => {
    const provider = new SharpProvider();
    const converted = await provider.convert({ inputPath, format: "webp" });

    expect(converted.outputPath).toBe(join(directory, "photo.webp"));
    expect((await sharp(converted.outputPath).metadata()).format).toBe("webp");

    const replaceSource = join(directory, "replace.jpg");
    await sharp(inputPath).toFile(replaceSource);
    await chmod(replaceSource, 0o600);
    const replaced = await provider.convert({
      inputPath: replaceSource,
      format: "png",
      replace: true,
    });

    expect(replaced.outputPath).toBe(join(directory, "replace.png"));
    expect((await stat(replaced.outputPath)).mode & 0o777).toBe(0o600);
    await expect(stat(replaceSource)).rejects.toThrow();
    expect((await sharp(replaced.outputPath).metadata()).format).toBe("png");

    const sameFormatSource = join(directory, "same-format.jpg");
    await sharp(inputPath).toFile(sameFormatSource);
    const sameFormatBefore = await readFile(sameFormatSource);
    const sameFormat = await provider.convert({
      inputPath: sameFormatSource,
      format: "jpeg",
      quality: 60,
      replace: true,
    });
    const sameFormatAfter = await readFile(sameFormatSource);

    expect(sameFormat.outputPath).toBe(sameFormatSource);
    expect(Buffer.compare(sameFormatBefore, sameFormatAfter)).not.toBe(0);
    await expect(
      stat(join(directory, "same-format-converted.jpg")),
    ).rejects.toThrow();
  });

  test("resizes, crops, and rotates images", async () => {
    const provider = new SharpProvider();
    const resized = await provider.resize({ inputPath, width: 8 });
    const cropped = await provider.crop({
      inputPath,
      left: 2,
      top: 1,
      width: 5,
      height: 4,
    });
    const rotated = await provider.rotate({ inputPath, degrees: 90 });

    expect([resized.width, resized.height]).toEqual([8, 4]);
    expect([cropped.width, cropped.height]).toEqual([5, 4]);
    expect([rotated.width, rotated.height]).toEqual([10, 20]);
  });

  test("inspects normalized image metadata", async () => {
    const result = await new SharpProvider().inspect({ inputPath });

    expect(result).toMatchObject({
      provider: "sharp",
      inputPath,
      format: "jpeg",
      width: 20,
      height: 10,
      channels: 3,
      hasAlpha: false,
    });
    expect(result.sizeBytes).toBeGreaterThan(0);
  });

  test("rejects invalid transform requests", async () => {
    const provider = new SharpProvider();

    await expect(provider.compress({ inputPath, quality: 0 })).rejects.toThrow(
      "image quality must be an integer from 1 to 100",
    );
    await expect(provider.resize({ inputPath })).rejects.toThrow(
      "image resize requires width or height",
    );
    await expect(
      provider.compress({ inputPath, outputPath: inputPath, overwrite: true }),
    ).rejects.toThrow("use replace to replace the input image");
    await expect(
      provider.convert({
        inputPath,
        format: "webp",
        outputPath: join(directory, "wrong.png"),
      }),
    ).rejects.toThrow("image output extension must match webp");
  });
});
