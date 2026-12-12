import { argumentAfter, lastArgument } from "../process-arguments.ts";
import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  defaultFfmpegConfig,
  FfmpegProvider,
} from "@src/services/media-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("FfmpegProvider", () => {
  test("inspects normalized media metadata with bounded ffprobe fields", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.inspect({ inputPath });

    expect(result).toMatchObject({
      provider: "ffmpeg",
      inputPath,
      formats: ["matroska", "webm"],
      durationSeconds: 5,
      bitrate: 160000,
      sizeBytes: 100,
      streams: [
        {
          index: 0,
          type: "video",
          codec: "h264",
          width: 640,
          height: 360,
          framesPerSecond: 30,
        },
        {
          index: 1,
          type: "audio",
          codec: "aac",
          sampleRate: 48000,
          channels: 2,
        },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.args).toContain("-show_entries");
    expect(calls[0]?.args.join(" ")).not.toContain("show_private_data");
  });

  test("ignores attached cover art when checking for a video stream", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "album.m4a");
    await writeFile(inputPath, "audio");
    const provider = new FfmpegProvider(defaultFfmpegConfig, {
      which: (binary) => binary,
      runProcess: async (command, args) =>
        processResult(
          command,
          args,
          JSON.stringify({
            format: { format_name: "m4a" },
            streams: [
              { ...videoStream(), disposition: { attached_pic: 1 } },
              audioStream(),
            ],
          }),
        ),
    });

    await expect(
      provider.convert({ inputPath, format: "mp4" }),
    ).rejects.toThrow("mp4 conversion requires a video stream");
    expect(await readdir(directory)).toEqual(["album.m4a"]);
  });

  test("format-changing replacement keeps private source permissions", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100), { mode: 0o600 });
    const result = await createProvider([]).convert({
      inputPath,
      format: "mp4",
      replace: true,
    });
    expect((await stat(result.outputPath)).mode & 0o777).toBe(0o600);
    expect(await readdir(directory)).toEqual(["clip.mp4"]);
  });

  test("converts video with deterministic MP4 arguments and commits safely", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.convert({ inputPath, format: "mp4" });

    expect(result).toMatchObject({
      provider: "ffmpeg",
      operation: "convert",
      inputPath,
      outputPath: join(directory, "clip.mp4"),
      format: "mp4",
      sizeBytes: 60,
      inputSizeBytes: 100,
    });
    expect((await readFile(result.outputPath)).byteLength).toBe(60);
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));
    expect(ffmpegCall?.args).toContain("0:V:0");
    expect(ffmpegCall?.args).toContain("libx264");
    expect(ffmpegCall?.args).toContain("+faststart");
    expect(ffmpegCall?.args).toContain("-nostdin");
  });

  test("extracts audio with the selected conversion preset", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.convert({ inputPath, format: "opus" });
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));

    expect(result.outputPath).toBe(join(directory, "clip.opus"));
    expect(ffmpegCall?.args).toContain("0:a:0");
    expect(ffmpegCall?.args).toContain("libopus");
    expect(ffmpegCall?.args).toContain("-vn");
  });

  test("trims only detected leading and trailing silence during audio conversion", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    await provider.convert({ inputPath, format: "wav", trimSilence: true });
    const detectionCall = calls.find((call) =>
      call.args.some((arg) => arg.startsWith("silencedetect=")),
    );
    const conversionCall = calls.find((call) =>
      call.args.includes("pcm_s16le"),
    );
    const filter = conversionCall?.args[conversionCall.args.indexOf("-af") + 1];

    expect(detectionCall?.args).toContain("0:a:0");
    expect(filter).toBe("atrim=start=0.95:end=4.05,asetpts=PTS-STARTPTS");
    expect(filter).not.toContain("silenceremove");
  });

  test("uses the selected audio stream duration for trailing silence", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "long-video.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    await provider.convert({ inputPath, format: "wav", trimSilence: true });
    const conversionCall = calls.find((call) =>
      call.args.includes("pcm_s16le"),
    );
    const filter = conversionCall?.args[conversionCall.args.indexOf("-af") + 1];

    expect(filter).toBe("atrim=start=0.95:end=4.05,asetpts=PTS-STARTPTS");
  });

  test("rejects silence trimming with video output", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100));
    const provider = createProvider([]);

    await expect(
      provider.convert({ inputPath, format: "mp4", trimSilence: true }),
    ).rejects.toThrow("silence trimming requires an audio output format");
  });

  test("compresses video with the requested preset only when output is smaller", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mov");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.compress({ inputPath, level: "strong" });
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));

    expect(result).toMatchObject({
      operation: "compress",
      outputPath: join(directory, "clip-compressed.mp4"),
      compressionLevel: "strong",
      sizeBytes: 60,
      inputSizeBytes: 100,
    });
    expect(ffmpegCall?.args).toContain("32");
    expect(ffmpegCall?.args).toContain("96k");
  });

  test("trims an accurate video range with deterministic encoding", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.trim({
      inputPath,
      startSeconds: 1.25,
      endSeconds: 3.5,
      format: "webm",
    });
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));

    expect(result).toMatchObject({
      operation: "trim",
      outputPath: join(directory, "clip-trimmed.webm"),
      format: "webm",
      startSeconds: 1.25,
      endSeconds: 3.5,
    });
    expect(ffmpegCall?.args).toContain("1.25");
    expect(ffmpegCall?.args).toContain("2.25");
    expect(ffmpegCall?.args).toContain("libvpx-vp9");
    expect(ffmpegCall?.args.indexOf("-ss")).toBeLessThan(
      ffmpegCall?.args.indexOf("-i") ?? 0,
    );
  });

  test("trims audio with the selected output format", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "speech.wav");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.trim({
      inputPath,
      startSeconds: 1,
      endSeconds: 3.5,
      format: "flac",
    });
    const ffmpegCall = calls.find((call) => call.args.includes("flac"));

    expect(result).toMatchObject({
      operation: "trim",
      outputPath: join(directory, "speech-trimmed.flac"),
      format: "flac",
      startSeconds: 1,
      endSeconds: 3.5,
    });
    expect(ffmpegCall?.args).toContain("0:a:0");
    expect(ffmpegCall?.args).toContain("2.5");
  });

  test("splits audio near earlier silence and preserves unrelated directory files", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "smart.wav");
    const outputDir = join(directory, "chunks");
    await writeFile(inputPath, new Uint8Array(100));
    await mkdir(outputDir);
    await writeFile(join(outputDir, "notes.txt"), "keep");
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.split({
      inputPath,
      targetDurationSeconds: 2,
      strategy: "silence-before",
      searchWindowSeconds: 1,
      minimumSilenceSeconds: 0.3,
      outputDir,
    });

    expect(result.outputPaths).toEqual([
      join(outputDir, "smart-001.wav"),
      join(outputDir, "smart-002.wav"),
      join(outputDir, "smart-003.wav"),
    ]);
    expect(result.manifest.parts).toEqual([
      {
        index: 1,
        file: "smart-001.wav",
        startMs: 0,
        endMs: 1600,
        durationMs: 1600,
      },
      {
        index: 2,
        file: "smart-002.wav",
        startMs: 1600,
        endMs: 3200,
        durationMs: 1600,
      },
      {
        index: 3,
        file: "smart-003.wav",
        startMs: 3200,
        endMs: 5000,
        durationMs: 1800,
      },
    ]);
    expect(await readFile(join(outputDir, "notes.txt"), "utf8")).toBe("keep");
    expect(JSON.parse(await readFile(result.manifestPath, "utf8"))).toEqual(
      result.manifest,
    );
    expect((await readdir(outputDir)).sort()).toEqual([
      "manifest.json",
      "notes.txt",
      "smart-001.wav",
      "smart-002.wav",
      "smart-003.wav",
    ]);

    await expect(
      provider.split({
        inputPath,
        targetDurationSeconds: 2,
        outputDir,
      }),
    ).rejects.toThrow("audio split output already exists");
    await expect(
      provider.split({
        inputPath,
        targetDurationSeconds: 2,
        outputDir,
        overwrite: true,
      }),
    ).resolves.toMatchObject({ outputDir });
    expect(await readFile(join(outputDir, "notes.txt"), "utf8")).toBe("keep");
  });

  test("keeps a sub-millisecond remainder in the final fixed split", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "speech.wav");
    await writeFile(inputPath, "audio");
    const calls: ProcessCall[] = [];
    const result = await createProvider(calls).split({
      inputPath,
      strategy: "fixed",
      targetDurationSeconds: 2.4998,
    });

    const parts = calls.filter((call) => call.command.endsWith("ffmpeg"));
    expect(parts.map(({ args }) => argumentAfter(args, "-ss"))).toEqual([
      "0",
      "2.4998",
    ]);
    expect(parts.map(({ args }) => argumentAfter(args, "-t"))).toEqual([
      "2.4998",
      "2.5002",
    ]);
    expect(result.manifest.parts.map((part) => part.endMs)).toEqual([
      2500, 5000,
    ]);
  });

  test("bounds audio split part counts", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "speech.wav");
    await writeFile(inputPath, new Uint8Array(100));
    const provider = createProvider([]);

    await expect(
      provider.split({ inputPath, targetDurationSeconds: 0.001 }),
    ).rejects.toThrow("supports at most 1000 parts");
  });

  test("remuxes every stream without encoding", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.remux({ inputPath, format: "mkv" });
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));

    expect(result).toMatchObject({
      operation: "remux",
      outputPath: join(directory, "clip.mkv"),
      format: "mkv",
    });
    expect(ffmpegCall?.args).toContain("0");
    expect(ffmpegCall?.args).toContain("copy");
    expect(ffmpegCall?.args).not.toContain("libx264");
  });

  test("extracts one thumbnail without replacing the source", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const result = await provider.thumbnail({
      inputPath,
      timestampSeconds: 2,
    });
    const ffmpegCall = calls.find((call) => call.command.endsWith("ffmpeg"));

    expect(result).toMatchObject({
      operation: "thumbnail",
      outputPath: join(directory, "clip-thumbnail.jpg"),
      format: "jpeg",
      timestampSeconds: 2,
    });
    expect(ffmpegCall?.args).toContain("-frames:v");
    expect(ffmpegCall?.args).toContain("mjpeg");
    expect(ffmpegCall?.args).toContain("0:V:0");
    await expect(
      provider.thumbnail({
        inputPath,
        timestampSeconds: 2,
        replace: true,
      } as never),
    ).rejects.toThrow("does not support replace");
    expect((await readFile(inputPath)).byteLength).toBe(100);
  });

  test("resizes, crops, and rotates video with bounded filters", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    await writeFile(inputPath, new Uint8Array(100));
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const resized = await provider.resize({
      inputPath,
      width: 320,
      height: 180,
    });
    const cropped = await provider.crop({
      inputPath,
      left: 20,
      top: 10,
      width: 320,
      height: 180,
      format: "webm",
    });
    const rotated = await provider.rotate({ inputPath, degrees: 45 });
    const filters = calls
      .filter((call) => call.command.endsWith("ffmpeg"))
      .map((call) => call.args[call.args.indexOf("-vf") + 1]);

    expect(resized).toMatchObject({
      operation: "resize",
      outputPath: join(directory, "clip-resized.mp4"),
      format: "mp4",
    });
    expect(cropped).toMatchObject({
      operation: "crop",
      outputPath: join(directory, "clip-cropped.webm"),
      format: "webm",
    });
    expect(rotated).toMatchObject({
      operation: "rotate",
      outputPath: join(directory, "clip-rotated.mp4"),
      format: "mp4",
    });
    expect(filters[0]).toContain("force_original_aspect_ratio=decrease");
    expect(filters[0]).toContain("force_divisible_by=2");
    expect(filters[1]).toBe("crop=w=320:h=180:x=20:y=10:exact=1,setsar=1");
    expect(filters[2]).toContain("rotate=angle=45*PI/180");
    expect(filters[2]).toContain("fillcolor=black");
  });

  test("rejects unsafe video edit dimensions and crop bounds", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const provider = createProvider([]);

    await expect(provider.resize({ inputPath, width: 321 })).rejects.toThrow(
      "positive even integer",
    );
    await expect(
      provider.crop({
        inputPath,
        left: 400,
        top: 0,
        width: 320,
        height: 180,
      }),
    ).rejects.toThrow("must fit within video dimensions");
    await expect(
      provider.rotate({ inputPath, degrees: Number.NaN }),
    ).rejects.toThrow("finite number");
  });

  test("cleans temporary output when compression is not smaller", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    const provider = createProvider([], 120);

    await expect(provider.compress({ inputPath })).rejects.toThrow(
      "did not produce a smaller file",
    );
    expect(await readdir(directory)).toEqual(["clip.mp4"]);
  });

  test("preserves existing outputs and rejects missing dependencies", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "clip.mkv");
    const outputPath = join(directory, "clip.mp4");
    await writeFile(inputPath, new Uint8Array(100));
    await writeFile(outputPath, "existing");
    const provider = createProvider([]);

    await expect(
      provider.convert({ inputPath, format: "mp4" }),
    ).rejects.toThrow("media output file already exists");
    expect(await readFile(outputPath, "utf8")).toBe("existing");

    const missing = new FfmpegProvider(defaultFfmpegConfig, {
      which: () => null,
    });
    await expect(missing.inspect({ inputPath })).rejects.toThrow(
      "ffprobe executable was not found",
    );
  });

  test("diagnoses required encoders and video filters", async () => {
    const provider = new FfmpegProvider(defaultFfmpegConfig, {
      which: (binary) => `/mock/${binary}`,
      runProcess: async (command, args) => {
        if (args.includes("-encoders")) {
          return processResult(
            command,
            args,
            [
              " V..... libx264 fixture",
              " V..... libvpx-vp9 fixture",
              " V..... mjpeg fixture",
              " V..... png fixture",
              " A..... aac fixture",
              " A..... flac fixture",
              " A..... libmp3lame fixture",
              " A..... libopus fixture",
              " A..... pcm_s16le fixture",
            ].join("\n"),
          );
        }
        if (args.includes("-filters")) {
          return processResult(
            command,
            args,
            [
              " .. crop V->V",
              " TS hflip V->V",
              " TS rotate V->V",
              " .. scale V->V",
              " .. setsar V->V",
              " .S transpose V->V",
              " T. vflip V->V",
              " .. asetpts A->A",
              " .. atrim A->A",
              " .. silencedetect A->A",
            ].join("\n"),
          );
        }
        return processResult(command, args, `${command} version 1`);
      },
    });

    await expect(provider.diagnose()).resolves.toEqual([
      expect.objectContaining({ name: "ffmpeg", ok: true }),
      expect.objectContaining({ name: "ffprobe", ok: true }),
    ]);
  });
});

type ProcessCall = {
  command: string;
  args: readonly string[];
};

function createProvider(calls: ProcessCall[], outputSize = 60): FfmpegProvider {
  return new FfmpegProvider(defaultFfmpegConfig, {
    which: (binary) => `/mock/${binary}`,
    runProcess: async (command, args) => {
      calls.push({ command, args });

      if (command.endsWith("ffprobe")) {
        return processResult(command, args, probeJson(lastArgument(args)));
      }

      if (args.some((arg) => arg.startsWith("silencedetect="))) {
        const inputPath = argumentAfter(args, "-i");
        const intervals = inputPath.endsWith("smart.wav")
          ? [
              "silence_start: 1.4",
              "silence_end: 1.8 | silence_duration: 0.4",
              "silence_start: 3",
              "silence_end: 3.4 | silence_duration: 0.4",
            ]
          : [
              "silence_start: 0",
              "silence_end: 1 | silence_duration: 1",
              "silence_start: 2",
              "silence_end: 3 | silence_duration: 1",
              "silence_start: 4",
              "silence_end: 5 | silence_duration: 1",
            ];
        return processResult(command, args, "", intervals.join("\n"));
      }

      const outputPath = lastArgument(args);
      await writeFile(outputPath, new Uint8Array(outputSize));
      return processResult(command, args);
    },
  });
}

function probeJson(path: string): string {
  const extension = path.slice(path.lastIndexOf(".")).toLowerCase();
  const audioOnly = [".mp3", ".m4a", ".opus", ".flac", ".wav"].includes(
    extension,
  );

  return JSON.stringify({
    streams: audioOnly ? [audioStream()] : [videoStream(), audioStream()],
    format: {
      format_name: extension === ".mkv" ? "matroska,webm" : extension.slice(1),
      format_long_name: "fixture media",
      duration: path.includes("long-video") ? "10.000000" : "5.000000",
      bit_rate: "160000",
    },
  });
}

function videoStream() {
  return {
    index: 0,
    codec_name: "h264",
    codec_type: "video",
    width: 640,
    height: 360,
    pix_fmt: "yuv420p",
    avg_frame_rate: "30/1",
    duration: "5.000000",
    bit_rate: "128000",
    disposition: { attached_pic: 0 },
  };
}

function audioStream() {
  return {
    index: 1,
    codec_name: "aac",
    codec_type: "audio",
    sample_rate: "48000",
    channels: 2,
    channel_layout: "stereo",
    duration: "5.000000",
    bit_rate: "32000",
    tags: { language: "und" },
    disposition: { attached_pic: 0 },
  };
}

function processResult(
  command: string,
  args: readonly string[],
  stdout = "",
  stderr = "",
): ProcessResult {
  return {
    command,
    args,
    exitCode: 0,
    stdout,
    stderr,
    durationMs: 1,
    timedOut: false,
  };
}

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-ffmpeg-test-"));
  temporaryDirectories.push(path);
  return path;
}
