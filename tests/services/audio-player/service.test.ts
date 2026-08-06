import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";

import {
  AudioPlayerService,
  defaultAudioPlayerConfig,
} from "@src/services/audio-player/index.ts";

describe("AudioPlayerService", () => {
  test("plays a temporary audio file and removes it afterward", async () => {
    let playedPath = "";
    const service = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => "/usr/bin/ffplay",
      runProcess: async (command, args) => {
        expect(command).toBe("/usr/bin/ffplay");
        expect(args.slice(0, 6)).toEqual([
          "-nodisp",
          "-autoexit",
          "-hide_banner",
          "-loglevel",
          "error",
          expect.any(String),
        ]);
        playedPath = args.at(-1) ?? "";
        expect(existsSync(playedPath)).toBe(true);
        expect(Array.from(new Uint8Array(await Bun.file(playedPath).arrayBuffer()))).toEqual([
          1, 2, 3,
        ]);
        return {
          command,
          args,
          exitCode: 0,
          stdout: "",
          stderr: "",
          durationMs: 25,
          timedOut: false,
        };
      },
    });

    const result = await service.play({
      audio: new Blob([new Uint8Array([1, 2, 3])], { type: "audio/mpeg" }),
      fileName: "speech.mp3",
    });

    expect(result.durationMs).toBe(25);
    expect(existsSync(playedPath)).toBe(false);
  });

  test("rejects missing ffplay and invalid audio before playback", async () => {
    const missing = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => null,
    });

    await expect(
      missing.play({
        audio: new Blob(["x"]),
        fileName: "speech.mp3",
      }),
    ).rejects.toThrow("ffplay executable was not found");

    const configured = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => "/usr/bin/ffplay",
    });

    await expect(
      configured.play({ audio: new Blob([]), fileName: "speech.mp3" }),
    ).rejects.toThrow("non-empty Blob");
    await expect(
      configured.play({ audio: new Blob(["x"]), fileName: "../speech.mp3" }),
    ).rejects.toThrow("must not contain a path");
  });

  test("maps timeout and nonzero playback failures", async () => {
    const timedOut = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => "/usr/bin/ffplay",
      runProcess: async (command, args) => ({
        command,
        args,
        exitCode: 143,
        stdout: "",
        stderr: "private",
        durationMs: 10,
        timedOut: true,
      }),
    });

    await expect(
      timedOut.play({ audio: new Blob(["x"]), fileName: "speech.wav" }),
    ).rejects.toThrow("ffplay timed out");

    const failed = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => "/usr/bin/ffplay",
      runProcess: async (command, args) => ({
        command,
        args,
        exitCode: 1,
        stdout: "",
        stderr: "private",
        durationMs: 10,
        timedOut: false,
      }),
    });

    await expect(
      failed.play({ audio: new Blob(["x"]), fileName: "speech.ogg" }),
    ).rejects.toThrow("ffplay failed with exit code 1");
  });

  test("diagnoses ffplay without playing audio", async () => {
    const service = new AudioPlayerService(defaultAudioPlayerConfig, {
      which: () => "/usr/bin/ffplay",
      runProcess: async (command, args) => ({
        command,
        args,
        exitCode: 0,
        stdout: "ffplay version fixture\nmore",
        stderr: "",
        durationMs: 1,
        timedOut: false,
      }),
    });

    expect(await service.diagnose()).toEqual({
      name: "ffplay",
      ok: true,
      configuredBinary: "ffplay",
      resolvedPath: "/usr/bin/ffplay",
      version: "ffplay version fixture",
    });
  });
});
