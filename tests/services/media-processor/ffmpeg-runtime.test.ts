import { afterAll, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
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
    if (!ffmpeg || !ffprobe) throw new Error("FFmpeg tools are unavailable");
    temporaryDirectory = await mkdtemp(join(tmpdir(), "blip-ffmpeg-runtime-"));
    const inputPath = join(temporaryDirectory, "source.mp4");
    await generateFixture(ffmpeg, inputPath);
    const provider = new FfmpegProvider({
      binary: ffmpeg,
      probeBinary: ffprobe,
      timeoutMs: 30_000,
    });
    const inputInspection = await provider.inspect({ inputPath });

    expect(
      inputInspection.streams.some((stream) => stream.type === "video"),
    ).toBe(true);
    expect(
      inputInspection.streams.some((stream) => stream.type === "audio"),
    ).toBe(true);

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

    const resized = await provider.resize({ inputPath, width: 160 });
    const resizedVideo = videoStreamOf(
      await provider.inspect({ inputPath: resized.outputPath }),
    );
    expect([resizedVideo.width, resizedVideo.height]).toEqual([160, 90]);

    const cropped = await provider.crop({
      inputPath,
      left: 20,
      top: 10,
      width: 160,
      height: 100,
    });
    const croppedVideo = videoStreamOf(
      await provider.inspect({ inputPath: cropped.outputPath }),
    );
    expect([croppedVideo.width, croppedVideo.height]).toEqual([160, 100]);

    const rotated = await provider.rotate({ inputPath, degrees: 90 });
    const rotatedVideo = videoStreamOf(
      await provider.inspect({ inputPath: rotated.outputPath }),
    );
    expect([rotatedVideo.width, rotatedVideo.height]).toEqual([180, 320]);

    const rotatedArbitrary = await provider.rotate({
      inputPath,
      degrees: 45,
      outputPath: join(temporaryDirectory, "rotated-45.mp4"),
    });
    const rotatedArbitraryVideo = videoStreamOf(
      await provider.inspect({ inputPath: rotatedArbitrary.outputPath }),
    );
    expect([rotatedArbitraryVideo.width, rotatedArbitraryVideo.height]).toEqual(
      [354, 354],
    );

    if (!webmPath) throw new Error("expected a WebM conversion");
    for (const format of mediaRemuxFormats) {
      const remuxInput = format === "webm" ? webmPath : inputPath;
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
      expect(
        thumbnailInspection.streams.some((stream) => stream.type === "video"),
      ).toBe(true);
    }

    const silenceInputPath = join(temporaryDirectory, "silence.wav");
    await generateSilenceFixture(ffmpeg, silenceInputPath);
    const silenceTrimmed = await provider.convert({
      inputPath: silenceInputPath,
      outputPath: join(temporaryDirectory, "silence-trimmed.wav"),
      format: "wav",
      trimSilence: true,
    });
    const silenceTrimmedInspection = await provider.inspect({
      inputPath: silenceTrimmed.outputPath,
    });
    expect(silenceTrimmedInspection.durationSeconds).toBeGreaterThan(2.9);
    expect(silenceTrimmedInspection.durationSeconds).toBeLessThan(3.2);

    const audioTrimmed = await provider.trim({
      inputPath: silenceInputPath,
      outputPath: join(temporaryDirectory, "range-trimmed.flac"),
      startSeconds: 1,
      endSeconds: 2,
      format: "flac",
    });
    const audioTrimmedInspection = await provider.inspect({
      inputPath: audioTrimmed.outputPath,
    });
    expect(audioTrimmedInspection.durationSeconds).toBeGreaterThan(0.9);
    expect(audioTrimmedInspection.durationSeconds).toBeLessThan(1.1);

    const splitOutputDir = join(temporaryDirectory, "parts");
    await mkdir(splitOutputDir);
    await writeFile(join(splitOutputDir, "notes.txt"), "keep");
    const split = await provider.split({
      inputPath: silenceInputPath,
      targetDurationSeconds: 2,
      strategy: "silence-before",
      searchWindowSeconds: 1,
      minimumSilenceSeconds: 0.5,
      outputDir: splitOutputDir,
    });
    expect(split.outputPaths).toHaveLength(3);
    expect(split.manifest.parts.map((part) => part.endMs)).toEqual([
      2000, 4000, 5000,
    ]);
    expect(JSON.parse(await readFile(split.manifestPath, "utf8"))).toEqual(
      split.manifest,
    );
    expect(await readFile(join(splitOutputDir, "notes.txt"), "utf8")).toBe(
      "keep",
    );
    for (const outputPath of split.outputPaths) {
      const outputInspection = await provider.inspect({
        inputPath: outputPath,
      });
      expect(outputInspection.streams[0]?.type).toBe("audio");
    }

    const compressed = await provider.compress({
      inputPath,
      level: "strong",
    });
    expect(compressed.sizeBytes).toBeLessThan((await stat(inputPath)).size);
  },
  90_000,
);

function videoStreamOf(
  inspection: Awaited<ReturnType<FfmpegProvider["inspect"]>>,
) {
  const stream = inspection.streams.find(
    (candidate) => candidate.type === "video" && !candidate.attachedPicture,
  );

  if (!stream) {
    throw new Error("runtime output has no video stream");
  }

  return stream;
}

async function generateFixture(
  binary: string,
  outputPath: string,
): Promise<void> {
  const process = Bun.spawn(
    [
      binary,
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
    { env: Bun.env, stdin: "ignore", stdout: "ignore", stderr: "pipe" },
  );
  const exitCode = await process.exited;

  if (exitCode !== 0) {
    throw new Error(
      `FFmpeg fixture generation failed with exit code ${exitCode}`,
    );
  }
}

async function generateSilenceFixture(
  binary: string,
  outputPath: string,
): Promise<void> {
  const process = Bun.spawn(
    [
      binary,
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-f",
      "lavfi",
      "-i",
      "aevalsrc=0:d=1:s=16000",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1000:duration=1:sample_rate=16000",
      "-f",
      "lavfi",
      "-i",
      "aevalsrc=0:d=1:s=16000",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1000:duration=1:sample_rate=16000",
      "-f",
      "lavfi",
      "-i",
      "aevalsrc=0:d=1:s=16000",
      "-filter_complex",
      "[0:a][1:a][2:a][3:a][4:a]concat=n=5:v=0:a=1",
      "-y",
      outputPath,
    ],
    { env: Bun.env, stdin: "ignore", stdout: "ignore", stderr: "pipe" },
  );
  const exitCode = await process.exited;

  if (exitCode !== 0) {
    throw new Error(
      `FFmpeg silence fixture generation failed with exit code ${exitCode}`,
    );
  }
}
