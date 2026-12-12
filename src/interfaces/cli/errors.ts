import {
  Aria2cNotFoundError,
  Aria2cProcessError,
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderProcessError,
  YtDlpNotFoundError,
  YtDlpProcessError,
} from "@src/services/media-downloader/index.ts";

export class CliUsageError extends Error {}

export function handleCliError(error: unknown, usage: string): number {
  console.error(error instanceof Error ? error.message : "unknown error");

  if (error instanceof CliUsageError) {
    console.error(usage);
    return 2;
  }

  if (error instanceof Aria2cNotFoundError) {
    console.error("Install aria2 and ensure aria2c is available on PATH.");
    return 127;
  }

  if (error instanceof YtDlpNotFoundError) {
    console.error("Install yt-dlp and ensure it is available on PATH.");
    return 127;
  }

  if (error instanceof InstaloaderNotFoundError) {
    console.error(
      "Install Instaloader and ensure instaloader is available on PATH.",
    );
    return 127;
  }

  if (
    error instanceof Aria2cProcessError ||
    error instanceof YtDlpProcessError ||
    error instanceof InstaloaderProcessError ||
    error instanceof InstaloaderAuthenticationError
  ) {
    const stderr = error.stderr?.trim();
    if (stderr) {
      console.error(stderr);
    }
  }

  return 1;
}
