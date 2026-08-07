import { describe, expect, test } from "bun:test";

import {
  MediaProcessorService,
  type CompressImageRequest,
  type ConvertImageRequest,
  type CropImageRequest,
  type InspectImageRequest,
  type RemoveImageBackgroundRequest,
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
      async diagnose() {
        return {
          name: "rembg" as const,
          ok: true,
          configuredBinary: "rembg",
        };
      },
      async removeBackground(request: RemoveImageBackgroundRequest) {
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
    const service = new MediaProcessorService(sharp, rembg);

    await service.compress({ inputPath: "a.jpg" });
    await service.convert({ inputPath: "b.jpg", format: "png" });
    await service.resize({ inputPath: "c.jpg", width: 10 });
    await service.crop({ inputPath: "d.jpg", left: 0, top: 0, width: 1, height: 1 });
    await service.rotate({ inputPath: "e.jpg", degrees: 90 });
    await service.inspect({ inputPath: "f.jpg" });
    const removed = await service.removeBackground({ inputPath: "g.jpg" });

    expect(calls).toEqual([
      "compress:a.jpg",
      "convert:b.jpg",
      "resize:c.jpg",
      "crop:d.jpg",
      "rotate:e.jpg",
      "inspect:f.jpg",
      "rmbg:g.jpg",
    ]);
    expect(removed.provider).toBe("rembg");
    expect(service.sharp).toBe(sharp);
    expect(service.rembg).toBe(rembg);
  });
});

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
