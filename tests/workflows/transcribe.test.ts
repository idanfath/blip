import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type {
  ConvertMediaRequest,
  MediaTransformResult,
} from "@src/services/media-processor/index.ts";
import type {
  SpeechTranscriptionRequest,
  SpeechTranscriptionResult,
} from "@src/services/speech-to-text/index.ts";
import { TranscribeWorkflow } from "@src/workflows/transcribe.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("TranscribeWorkflow", () => {
  test("sends supported audio directly to speech-to-text", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "recording.mp3");
    await writeFile(inputPath, new Uint8Array([1, 2, 3]));
    let transcriptionRequest: SpeechTranscriptionRequest | undefined;
    const workflow = new TranscribeWorkflow(
      {
        async convertMedia(): Promise<MediaTransformResult> {
          throw new Error("unexpected conversion");
        },
      },
      {
        async transcribe(request) {
          transcriptionRequest = request;
          return transcriptionResult();
        },
      },
    );

    const result = await workflow.run({
      inputPath,
      provider: "groq",
      model: "whisper-large-v3-turbo",
    });

    expect(result.text).toBe("hello");
    expect(transcriptionRequest?.audio.fileName).toBe("recording.mp3");
    expect(transcriptionRequest?.audio.content.size).toBe(3);
  });

  test("converts video to temporary WAV, trims edge silence, and cleans up", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "interview.mp4");
    await writeFile(inputPath, new Uint8Array([1]));
    let conversionRequest: ConvertMediaRequest | undefined;
    let temporaryOutputPath: string | undefined;
    const signal = new AbortController().signal;
    const workflow = new TranscribeWorkflow(
      {
        async convertMedia(request) {
          conversionRequest = request;
          const result = conversionResult(request);
          temporaryOutputPath = result.outputPath;
          await writeFile(temporaryOutputPath, new Uint8Array([1, 2]));
          return result;
        },
      },
      {
        async transcribe(request) {
          expect(request.audio.fileName).toBe("audio.wav");
          expect(request.audio.content.size).toBe(2);
          expect(request.timestamps).toEqual(["segment"]);
          return transcriptionResult();
        },
      },
    );

    await workflow.run({
      inputPath,
      trimSilence: true,
      timestamps: ["segment"],
      signal,
    });

    expect(conversionRequest).toMatchObject({
      inputPath: resolve(inputPath),
      format: "wav",
      trimSilence: true,
      signal,
    });
    if (!temporaryOutputPath)
      throw new Error("expected a temporary output path");
    await expect(stat(temporaryOutputPath)).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect((await stat(inputPath)).isFile()).toBe(true);
  });

  test("cleans temporary audio after provider failure", async () => {
    const directory = await makeTemporaryDirectory();
    const inputPath = join(directory, "interview.mp4");
    await writeFile(inputPath, new Uint8Array([1]));
    let temporaryOutputPath: string | undefined;
    const failingWorkflow = new TranscribeWorkflow(
      {
        async convertMedia(request) {
          const result = conversionResult(request);
          temporaryOutputPath = result.outputPath;
          await writeFile(temporaryOutputPath, new Uint8Array([1]));
          return result;
        },
      },
      {
        async transcribe(): Promise<SpeechTranscriptionResult> {
          throw new Error("provider failed");
        },
      },
    );

    await expect(failingWorkflow.run({ inputPath })).rejects.toThrow(
      "provider failed",
    );
    if (!temporaryOutputPath)
      throw new Error("expected a temporary output path");
    await expect(stat(temporaryOutputPath)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

function transcriptionResult(): SpeechTranscriptionResult {
  return {
    provider: "groq",
    model: "whisper-large-v3-turbo",
    text: "hello",
    durationMs: 1,
  };
}

function conversionResult(request: ConvertMediaRequest): MediaTransformResult {
  if (!request.outputPath) throw new Error("expected a temporary output path");
  return {
    provider: "ffmpeg",
    operation: "convert",
    inputPath: request.inputPath,
    outputPath: request.outputPath,
    format: request.format,
    sizeBytes: 2,
    inputSizeBytes: 1,
    durationMs: 1,
  };
}

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-transcribe-test-"));
  temporaryDirectories.push(path);
  return path;
}
