import {
  Aria2cNotFoundError,
  Aria2cProcessError,
} from "@src/services/media-downloader/index.ts";

export class CliUsageError extends Error {}

export function handleCliError(error: unknown, usage: string): number {
  if (error instanceof CliUsageError) {
    console.error(error.message);
    console.error(usage);
    return 2;
  }

  if (error instanceof Aria2cNotFoundError) {
    console.error(error.message);
    console.error("Install aria2 and ensure aria2c is available on PATH.");
    return 127;
  }

  if (error instanceof Aria2cProcessError) {
    console.error(error.message);

    if (error.stderr?.trim()) {
      console.error(error.stderr.trim());
    }

    return 1;
  }

  if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error("unknown error");
  }

  return 1;
}
