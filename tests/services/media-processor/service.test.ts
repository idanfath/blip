import { describe, expect, test } from "bun:test";

import {
  MediaProcessorService,
  selectBackgroundRemovalProvider,
  type CompressImageRequest,
  type ConvertImageRequest,
  type CropImageRequest,
  type InspectImageRequest,
  type ProviderRemoveImageBackgroundRequest,
  type ResizeImageRequest,
  type RotateImageRequest,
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
    const service = new MediaProcessorService(sharp, libheif, rembg, removebg);

    await service.compress({ inputPath: "a.jpg" });
    await service.convert({ inputPath: "b.jpg", format: "png" });
    await service.convert({ inputPath: "phone.HEIC", format: "png" });
    await service.convert({ inputPath: "photo.png", format: "heic" });
    await service.resize({ inputPath: "c.jpg", width: 10 });
    await service.crop({ inputPath: "d.jpg", left: 0, top: 0, width: 1, height: 1 });
    await service.rotate({ inputPath: "e.jpg", degrees: 90 });
    await service.inspect({ inputPath: "f.jpg" });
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
      "rmbg:g.jpg",
    ]);
    expect(removed.provider).toBe("rembg");
    expect(service.sharp).toBe(sharp);
    expect(service.libheif).toBe(libheif);
    expect(service.rembg).toBe(rembg);
    expect(service.removebg).toBe(removebg);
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
        removeBackground: async (request: ProviderRemoveImageBackgroundRequest) =>
          backgroundRemovalResult("rembg", request.inputPath),
      },
      {
        config: {},
        removeBackground: async (request: ProviderRemoveImageBackgroundRequest) =>
          backgroundRemovalResult("removebg", request.inputPath),
      },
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
        removeBackground: async (request: ProviderRemoveImageBackgroundRequest) =>
          backgroundRemovalResult("rembg", request.inputPath),
      },
      {
        config: {},
        removeBackground: async (request: ProviderRemoveImageBackgroundRequest) =>
          backgroundRemovalResult("removebg", request.inputPath),
      },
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
