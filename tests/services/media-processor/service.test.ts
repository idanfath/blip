import { describe, expect, test } from "bun:test";

import {
  MediaProcessorService,
  selectBackgroundRemovalProvider,
  type CompressMediaRequest,
  type CompressImageRequest,
  type ConvertImageRequest,
  type ConvertMediaRequest,
  type CropImageRequest,
  type CropMediaRequest,
  type InspectImageRequest,
  type InspectMediaRequest,
  type ProviderRemoveImageBackgroundRequest,
  type RemuxMediaRequest,
  type ResizeImageRequest,
  type ResizeMediaRequest,
  type RotateImageRequest,
  type RotateMediaRequest,
  type SplitMediaRequest,
  type ThumbnailMediaRequest,
  type TrimMediaRequest,
} from "@src/services/media-processor/index.ts";

describe("MediaProcessorService", () => {
  test("routes Sharp image operations and rembg background removal", async () => {
    const calls: string[] = [];
    const sharp = {
      async compress(request: CompressImageRequest) {
        calls.push(`compress:${request.inputPath}`);
        return transformResult("compress", request.inputPath);
      },
      async convert(request: ConvertImageRequest) {
        calls.push(`convert:${request.inputPath}`);
        return transformResult("convert", request.inputPath);
      },
      async resize(request: ResizeImageRequest) {
        calls.push(`resize:${request.inputPath}`);
        return transformResult("resize", request.inputPath);
      },
      async crop(request: CropImageRequest) {
        calls.push(`crop:${request.inputPath}`);
        return transformResult("crop", request.inputPath);
      },
      async rotate(request: RotateImageRequest) {
        calls.push(`rotate:${request.inputPath}`);
        return transformResult("rotate", request.inputPath);
      },
      async inspect(request: InspectImageRequest) {
        calls.push(`inspect:${request.inputPath}`);
        return {
          provider: "sharp" as const,
          inputPath: request.inputPath,
          format: "png",
          sizeBytes: 10,
        };
      },
    };
    const rembg = {
      isAvailable: () => true,
      async diagnose() {
        return {
          name: "rembg" as const,
          ok: true,
          configuredBinary: "rembg",
        };
      },
      async removeBackground(request: ProviderRemoveImageBackgroundRequest) {
        calls.push(`rmbg:${request.inputPath}`);
        return {
          provider: "rembg" as const,
          operation: "removeBackground" as const,
          inputPath: request.inputPath,
          outputPath: "subject-rmbg.png",
          format: "png" as const,
          sizeBytes: 10,
          durationMs: 20,
        };
      },
    };
    const removebg = {
      config: {},
      async removeBackground(request: ProviderRemoveImageBackgroundRequest) {
        calls.push(`removebg:${request.inputPath}`);
        return {
          provider: "removebg" as const,
          operation: "removeBackground" as const,
          inputPath: request.inputPath,
          outputPath: "subject-rmbg.png",
          format: "png" as const,
          sizeBytes: 10,
          durationMs: 20,
        };
      },
    };
    const libheif = createLibheifStub(calls);
    const ffmpeg = createFfmpegStub(calls);
    const service = new MediaProcessorService(
      sharp,
      libheif,
      rembg,
      removebg,
      ffmpeg,
    );

    await service.compress({ inputPath: "a.jpg" });
    await service.convert({ inputPath: "b.jpg", format: "png" });
    await service.convert({ inputPath: "phone.HEIC", format: "png" });
    await service.convert({ inputPath: "photo.png", format: "heic" });
    await service.resize({ inputPath: "c.jpg", width: 10 });
    await service.crop({
      inputPath: "d.jpg",
      left: 0,
      top: 0,
      width: 1,
      height: 1,
    });
    await service.rotate({ inputPath: "e.jpg", degrees: 90 });
    await service.inspect({ inputPath: "f.jpg" });
    await service.inspectMedia({ inputPath: "clip.mp4" });
    await service.convertMedia({ inputPath: "clip.mkv", format: "mp4" });
    await service.compressMedia({ inputPath: "clip.mp4" });
    await service.trimMedia({
      inputPath: "clip.mp4",
      startSeconds: 1,
      endSeconds: 2,
    });
    await service.splitMedia({
      inputPath: "speech.wav",
      targetDurationSeconds: 60,
    });
    await service.remuxMedia({ inputPath: "clip.mkv", format: "mp4" });
    await service.thumbnailMedia({
      inputPath: "clip.mp4",
      timestampSeconds: 1,
    });
    await service.resizeMedia({ inputPath: "clip.mp4", width: 320 });
    await service.cropMedia({
      inputPath: "clip.mp4",
      left: 0,
      top: 0,
      width: 320,
      height: 180,
    });
    await service.rotateMedia({ inputPath: "clip.mp4", degrees: 90 });
    const removed = await service.removeBackground({ inputPath: "g.jpg" });

    expect(calls).toEqual([
      "compress:a.jpg",
      "convert:b.jpg",
      "libheif:phone.HEIC",
      "libheif:photo.png",
      "resize:c.jpg",
      "crop:d.jpg",
      "rotate:e.jpg",
      "inspect:f.jpg",
      "media-inspect:clip.mp4",
      "media-convert:clip.mkv",
      "media-compress:clip.mp4",
      "media-trim:clip.mp4",
      "media-split:speech.wav",
      "media-remux:clip.mkv",
      "media-thumbnail:clip.mp4",
      "media-resize:clip.mp4",
      "media-crop:clip.mp4",
      "media-rotate:clip.mp4",
      "rmbg:g.jpg",
    ]);
    expect(removed.provider).toBe("rembg");
    expect(service.sharp).toBe(sharp);
    expect(service.libheif).toBe(libheif);
    expect(service.rembg).toBe(rembg);
    expect(service.removebg).toBe(removebg);
    expect(service.ffmpeg).toBe(ffmpeg);
  });

  test("selects background removal providers without fallback", async () => {
    const calls: string[] = [];
    const sharp = createSharpStub();
    const rembg = {
      isAvailable: () => true,
      async diagnose() {
        return { name: "rembg" as const, ok: true, configuredBinary: "rembg" };
      },
      async removeBackground(request: ProviderRemoveImageBackgroundRequest) {
        calls.push(`rembg:${request.inputPath}`);
        return backgroundRemovalResult("rembg", request.inputPath);
      },
    };
    const removebg = {
      config: { apiKey: "secret" },
      async removeBackground(request: ProviderRemoveImageBackgroundRequest) {
        calls.push(`removebg:${request.inputPath}`);
        throw new Error("remove.bg failed");
      },
    };
    const service = new MediaProcessorService(
      sharp,
      createLibheifStub(calls),
      rembg,
      removebg,
      createFfmpegStub(),
      "removebg",
    );

    await expect(
      service.removeBackground({ inputPath: "a.jpg", provider: "removebg" }),
    ).rejects.toThrow("remove.bg failed");
    expect(calls).toEqual(["removebg:a.jpg"]);

    await service.removeBackground({ inputPath: "b.jpg", provider: "rembg" });
    expect(calls).toEqual(["removebg:a.jpg", "rembg:b.jpg"]);
    await expect(
      service.removeBackground({
        inputPath: "c.jpg",
        provider: "removebg",
        model: "u2net",
      }),
    ).rejects.toThrow("rembg model requires the rembg provider");
  });

  test("rejects unsupported HEIC pairs without provider fallback", async () => {
    const calls: string[] = [];
    const service = new MediaProcessorService(
      createSharpStub(),
      createLibheifStub(calls),
      {
        isAvailable: () => false,
        diagnose: async () => ({
          name: "rembg" as const,
          ok: false,
          configuredBinary: "rembg",
        }),
        removeBackground: async (
          request: ProviderRemoveImageBackgroundRequest,
        ) => backgroundRemovalResult("rembg", request.inputPath),
      },
      {
        config: {},
        removeBackground: async (
          request: ProviderRemoveImageBackgroundRequest,
        ) => backgroundRemovalResult("removebg", request.inputPath),
      },
      createFfmpegStub(),
    );

    expect(() =>
      service.convert({ inputPath: "photo.heic", format: "webp" }),
    ).toThrow("HEIC conversion supports only");
    expect(() =>
      service.convert({ inputPath: "photo.webp", format: "heic" }),
    ).toThrow("HEIC conversion supports only");
    expect(calls).toEqual([]);
  });

  test("does not fall back to Sharp after a libheif failure", async () => {
    const calls: string[] = [];
    const sharp = {
      ...createSharpStub(),
      async convert(request: ConvertImageRequest) {
        calls.push("sharp");
        return transformResult("convert", request.inputPath);
      },
    };
    const libheif = {
      diagnose: async () => [],
      async convert() {
        calls.push("libheif");
        throw new Error("libheif failed");
      },
    };
    const service = new MediaProcessorService(
      sharp,
      libheif,
      {
        isAvailable: () => false,
        diagnose: async () => ({
          name: "rembg" as const,
          ok: false,
          configuredBinary: "rembg",
        }),
        removeBackground: async (
          request: ProviderRemoveImageBackgroundRequest,
        ) => backgroundRemovalResult("rembg", request.inputPath),
      },
      {
        config: {},
        removeBackground: async (
          request: ProviderRemoveImageBackgroundRequest,
        ) => backgroundRemovalResult("removebg", request.inputPath),
      },
      createFfmpegStub(),
    );

    await expect(
      service.convert({ inputPath: "photo.heic", format: "png" }),
    ).rejects.toThrow("libheif failed");
    expect(calls).toEqual(["libheif"]);
  });
});

describe("selectBackgroundRemovalProvider", () => {
  test("uses explicit, default, or sole usable provider", () => {
    expect(
      selectBackgroundRemovalProvider("rembg", "removebg", true, true),
    ).toBe("rembg");
    expect(
      selectBackgroundRemovalProvider(undefined, "removebg", true, true),
    ).toBe("removebg");
    expect(
      selectBackgroundRemovalProvider(undefined, undefined, false, true),
    ).toBe("removebg");
  });

  test("rejects unavailable and ambiguous selection", () => {
    expect(() =>
      selectBackgroundRemovalProvider("removebg", undefined, true, false),
    ).toThrow("background removal provider is not usable: removebg");
    expect(() =>
      selectBackgroundRemovalProvider(undefined, undefined, false, false),
    ).toThrow("no background removal providers are usable");
    expect(() =>
      selectBackgroundRemovalProvider(undefined, undefined, true, true),
    ).toThrow("multiple background removal providers are usable");
  });
});

function createSharpStub() {
  return {
    compress: async (request: CompressImageRequest) =>
      transformResult("compress", request.inputPath),
    convert: async (request: ConvertImageRequest) =>
      transformResult("convert", request.inputPath),
    resize: async (request: ResizeImageRequest) =>
      transformResult("resize", request.inputPath),
    crop: async (request: CropImageRequest) =>
      transformResult("crop", request.inputPath),
    rotate: async (request: RotateImageRequest) =>
      transformResult("rotate", request.inputPath),
    inspect: async (request: InspectImageRequest) => ({
      provider: "sharp" as const,
      inputPath: request.inputPath,
      format: "png",
      sizeBytes: 10,
    }),
  };
}

function createFfmpegStub(calls: string[] = []) {
  return {
    config: {
      binary: "ffmpeg",
      probeBinary: "ffprobe",
      timeoutMs: 1000,
    },
    diagnose: async () => [],
    async inspect(request: InspectMediaRequest) {
      calls.push(`media-inspect:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        inputPath: request.inputPath,
        formats: ["mp4"],
        sizeBytes: 10,
        streams: [{ index: 0, type: "video" as const, codec: "h264" }],
        durationMs: 1,
      };
    },
    async convert(request: ConvertMediaRequest) {
      calls.push(`media-convert:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "convert" as const,
        inputPath: request.inputPath,
        outputPath: "clip.mp4",
        format: request.format,
        sizeBytes: 8,
        inputSizeBytes: 10,
        durationMs: 2,
      };
    },
    async compress(request: CompressMediaRequest) {
      calls.push(`media-compress:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "compress" as const,
        inputPath: request.inputPath,
        outputPath: "clip-compressed.mp4",
        format: "mp4" as const,
        sizeBytes: 8,
        inputSizeBytes: 10,
        compressionLevel: request.level ?? "balanced",
        durationMs: 2,
      };
    },
    async trim(request: TrimMediaRequest) {
      calls.push(`media-trim:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "trim" as const,
        inputPath: request.inputPath,
        outputPath: "clip-trimmed.mp4",
        format: request.format ?? ("mp4" as const),
        sizeBytes: 8,
        inputSizeBytes: 10,
        startSeconds: request.startSeconds,
        endSeconds: request.endSeconds,
        durationMs: 2,
      };
    },
    async split(request: SplitMediaRequest) {
      calls.push(`media-split:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "split" as const,
        inputPath: request.inputPath,
        outputDir: "speech-parts",
        outputPaths: ["speech-parts/speech-001.wav"],
        manifestPath: "speech-parts/manifest.json",
        manifest: {
          version: 1 as const,
          inputPath: request.inputPath,
          format: "wav" as const,
          strategy: request.strategy ?? ("fixed" as const),
          targetDurationMs: request.targetDurationSeconds * 1000,
          searchWindowMs: 90_000,
          minimumSilenceMs: 700,
          silenceThresholdDb: -50,
          parts: [
            {
              index: 1,
              file: "speech-001.wav",
              startMs: 0,
              endMs: 1000,
              durationMs: 1000,
            },
          ],
        },
        durationMs: 2,
      };
    },
    async remux(request: RemuxMediaRequest) {
      calls.push(`media-remux:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "remux" as const,
        inputPath: request.inputPath,
        outputPath: `clip.${request.format}`,
        format: request.format,
        sizeBytes: 8,
        inputSizeBytes: 10,
        durationMs: 2,
      };
    },
    async thumbnail(request: ThumbnailMediaRequest) {
      calls.push(`media-thumbnail:${request.inputPath}`);
      return {
        provider: "ffmpeg" as const,
        operation: "thumbnail" as const,
        inputPath: request.inputPath,
        outputPath: "clip-thumbnail.jpg",
        format: request.format ?? ("jpeg" as const),
        sizeBytes: 8,
        inputSizeBytes: 10,
        timestampSeconds: request.timestampSeconds,
        durationMs: 2,
      };
    },
    async resize(request: ResizeMediaRequest) {
      calls.push(`media-resize:${request.inputPath}`);
      return mediaEditResult("resize", request.inputPath, request.format);
    },
    async crop(request: CropMediaRequest) {
      calls.push(`media-crop:${request.inputPath}`);
      return mediaEditResult("crop", request.inputPath, request.format);
    },
    async rotate(request: RotateMediaRequest) {
      calls.push(`media-rotate:${request.inputPath}`);
      return mediaEditResult("rotate", request.inputPath, request.format);
    },
  };
}

function mediaEditResult(
  operation: "resize" | "crop" | "rotate",
  inputPath: string,
  format: "mp4" | "webm" = "mp4",
) {
  return {
    provider: "ffmpeg" as const,
    operation,
    inputPath,
    outputPath: `clip-${operation}.${format}`,
    format,
    sizeBytes: 8,
    inputSizeBytes: 10,
    durationMs: 2,
  };
}

function createLibheifStub(calls: string[]) {
  return {
    diagnose: async () => [],
    async convert(request: ConvertImageRequest) {
      calls.push(`libheif:${request.inputPath}`);
      return {
        ...transformResult("convert", request.inputPath),
        provider: "libheif" as const,
        format: request.format,
      };
    },
  };
}

function backgroundRemovalResult(
  provider: "rembg" | "removebg",
  inputPath: string,
) {
  return {
    provider,
    operation: "removeBackground" as const,
    inputPath,
    outputPath: `${inputPath}.png`,
    format: "png" as const,
    sizeBytes: 10,
    durationMs: 20,
  };
}

function transformResult(
  operation: "compress" | "convert" | "resize" | "crop" | "rotate",
  inputPath: string,
) {
  return {
    provider: "sharp" as const,
    operation,
    inputPath,
    outputPath: `${inputPath}.out`,
    format: "png" as const,
    width: 1,
    height: 1,
    sizeBytes: 10,
  };
}
