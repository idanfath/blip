import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FfmpegProvider,
  mediaConvertFormats,
  mediaRemuxFormats,
  mediaThumbnailFormats,
} from "@src/services/media-processor/index.ts";

const ffmpeg = Bun.which("ffmpeg");
const ffprobe = Bun.which("ffprobe");
let temporaryDirectory: string | undefined;

afterAll(async () => {
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test.skipIf(!ffmpeg || !ffprobe)(
  "FFmpeg runtime supports every documented initial media format",
  async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), "blip-ffmpeg-runtime-"));
    const inputPath = join(temporaryDirectory, "source.mp4");
    await generateFixture(inputPath);
    const provider = new FfmpegProvider({
      binary: ffmpeg!,
      probeBinary: ffprobe!,
      timeoutMs: 30_000,
    });
    const inputInspection = await provider.inspect({ inputPath });

    expect(inputInspection.streams.some((stream) => stream.type === "video")).toBe(
      true,
    );
    expect(inputInspection.streams.some((stream) => stream.type === "audio")).toBe(
      true,
    );

    let webmPath: string | undefined;
    for (const format of mediaConvertFormats) {
      const result = await provider.convert({ inputPath, format });
      const outputInspection = await provider.inspect({
        inputPath: result.outputPath,
      });

      expect(result.sizeBytes).toBeGreaterThan(0);
      expect(outputInspection.streams.length).toBeGreaterThan(0);
      if (format === "webm") {
        webmPath = result.outputPath;
      }
    }

    const trimmed = await provider.trim({
      inputPath,
      startSeconds: 0.5,
      endSeconds: 1.5,
    });
    const trimmedInspection = await provider.inspect({
      inputPath: trimmed.outputPath,
    });
    expect(trimmedInspection.durationSeconds).toBeGreaterThan(0.9);
    expect(trimmedInspection.durationSeconds).toBeLessThan(1.2);

    for (const format of mediaRemuxFormats) {
      const remuxInput = format === "webm" ? webmPath! : inputPath;
      const before = await provider.inspect({ inputPath: remuxInput });
      const remuxed = await provider.remux({ inputPath: remuxInput, format });
      const after = await provider.inspect({ inputPath: remuxed.outputPath });
      expect(after.streams.map((stream) => stream.codec)).toEqual(
        before.streams.map((stream) => stream.codec),
      );
    }

    for (const format of mediaThumbnailFormats) {
      const thumbnail = await provider.thumbnail({
        inputPath,
        timestampSeconds: 1,
        format,
      });
      const thumbnailInspection = await provider.inspect({
        inputPath: thumbnail.outputPath,
      });
      expect(thumbnailInspection.streams.some((stream) => stream.type === "video"))
        .toBe(true);
    }

    const compressed = await provider.compress({
      inputPath,
      level: "strong",
    });
    expect(compressed.sizeBytes).toBeLessThan((await stat(inputPath)).size);
  },
  60_000,
);

async function generateFixture(outputPath: string): Promise<void> {
  const process = Bun.spawn(
    [
      ffmpeg!,
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=320x180:rate=15:duration=3",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1000:sample_rate=48000:duration=3",
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "10",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-y",
      outputPath,
    ],
    { stdin: "ignore", stdout: "ignore", stderr: "pipe" },
  );
  const exitCode = await process.exited;

  if (exitCode !== 0) {
    throw new Error(`FFmpeg fixture generation failed with exit code ${exitCode}`);
  }
}
