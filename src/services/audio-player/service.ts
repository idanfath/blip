import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import {
  defaultAudioPlayerConfig,
  type AudioPlayerConfig,
} from "./config.ts";
import type {
  AudioPlayerDiagnostic,
  PlayAudioRequest,
  PlayAudioResult,
} from "./types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

type AudioPlayerDependencies = {
  which: (binary: string) => string | null;
  runProcess: ProcessRunner;
};

const doctorTimeoutMs = 5000;
const supportedExtensions = [".mp3", ".wav", ".ogg", ".flac", ".aac"];

export class AudioPlayerService {
  readonly config: AudioPlayerConfig;
  private readonly dependencies: AudioPlayerDependencies;

  constructor(
    config: AudioPlayerConfig = defaultAudioPlayerConfig,
    dependencies: Partial<AudioPlayerDependencies> = {},
  ) {
    this.config = { ...config };
    this.dependencies = {
      which: dependencies.which ?? ((binary) => Bun.which(binary)),
      runProcess: dependencies.runProcess ?? runProcess,
    };
  }

  async play(request: PlayAudioRequest): Promise<PlayAudioResult> {
    const audio = validateAudio(request.audio);
    const fileName = validateFileName(request.fileName);
    const binary = this.resolveBinary();
    const directory = await mkdtemp(join(tmpdir(), "blip-audio-"));
    const path = join(directory, fileName);

    try {
      await writeFile(path, new Uint8Array(await audio.arrayBuffer()), {
        flag: "wx",
      });

      let result: ProcessResult;

      try {
        result = await this.dependencies.runProcess(
          binary,
          ["-nodisp", "-autoexit", "-hide_banner", "-loglevel", "error", path],
          {
            timeoutMs: this.config.timeoutMs,
            maxOutputBytes: 1024 * 1024,
          },
        );
      } catch {
        throw new Error("failed to start ffplay");
      }

      if (result.timedOut) {
        throw new Error(`ffplay timed out after ${this.config.timeoutMs}ms`);
      }

      if (result.exitCode !== 0) {
        throw new Error(`ffplay failed with exit code ${result.exitCode}`);
      }

      return { durationMs: result.durationMs };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async diagnose(): Promise<AudioPlayerDiagnostic> {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      return {
        name: "ffplay",
        ok: false,
        configuredBinary: this.config.binary,
        error: `executable not found: ${this.config.binary}`,
      };
    }

    try {
      const result = await this.dependencies.runProcess(
        resolvedPath,
        ["-version"],
        { timeoutMs: doctorTimeoutMs },
      );

      if (result.timedOut) {
        return {
          name: "ffplay",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: `version check timed out after ${doctorTimeoutMs}ms`,
        };
      }

      if (result.exitCode !== 0) {
        return {
          name: "ffplay",
          ok: false,
          configuredBinary: this.config.binary,
          resolvedPath,
          error: result.stderr.trim() || `exited with code ${result.exitCode}`,
        };
      }

      return {
        name: "ffplay",
        ok: true,
        configuredBinary: this.config.binary,
        resolvedPath,
        version: firstLine(result.stdout),
      };
    } catch (error) {
      return {
        name: "ffplay",
        ok: false,
        configuredBinary: this.config.binary,
        resolvedPath,
        error: error instanceof Error ? error.message : "version check failed",
      };
    }
  }

  private resolveBinary(): string {
    const resolvedPath = this.dependencies.which(this.config.binary);

    if (!resolvedPath) {
      throw new Error(`ffplay executable was not found: ${this.config.binary}`);
    }

    return resolvedPath;
  }
}

function validateAudio(value: Blob): Blob {
  if (!(value instanceof Blob) || value.size === 0) {
    throw new TypeError("audio player input must be a non-empty Blob");
  }

  return value;
}

function validateFileName(value: string): string {
  const fileName = value.trim();

  if (!fileName || basename(fileName) !== fileName) {
    throw new TypeError("audio player filename must not contain a path");
  }

  if (!supportedExtensions.includes(extname(fileName).toLowerCase())) {
    throw new TypeError("audio player filename has an unsupported extension");
  }

  return fileName;
}

function firstLine(value: string): string | undefined {
  const line = value.split(/\r?\n/, 1)[0]?.trim();
  return line || undefined;
}
