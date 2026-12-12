import { expect, spyOn, test } from "bun:test";

import { CliUsageError, handleCliError } from "@src/interfaces/cli/errors.ts";
import {
  Aria2cNotFoundError,
  Aria2cProcessError,
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderOutputError,
  InstaloaderProcessError,
  YtDlpNotFoundError,
  YtDlpProcessError,
} from "@src/services/media-downloader/index.ts";

const usage = "Usage: blip download <url>";

test.each<[string, unknown, number, string[]]>([
  ["usage", new CliUsageError("missing URL"), 2, ["missing URL", usage]],
  [
    "missing aria2c",
    new Aria2cNotFoundError("aria2c"),
    127,
    [
      "aria2c executable not found: aria2c",
      "Install aria2 and ensure aria2c is available on PATH.",
    ],
  ],
  [
    "missing yt-dlp",
    new YtDlpNotFoundError("yt-dlp"),
    127,
    [
      "yt-dlp executable not found: yt-dlp",
      "Install yt-dlp and ensure it is available on PATH.",
    ],
  ],
  [
    "missing Instaloader",
    new InstaloaderNotFoundError("instaloader"),
    127,
    [
      "instaloader executable not found: instaloader",
      "Install Instaloader and ensure instaloader is available on PATH.",
    ],
  ],
  [
    "aria2c failure",
    new Aria2cProcessError("download failed"),
    1,
    ["download failed"],
  ],
  [
    "yt-dlp failure",
    new YtDlpProcessError("download failed", 7, "\n  denied \n"),
    1,
    ["download failed", "denied"],
  ],
  [
    "Instaloader failure",
    new InstaloaderProcessError("download failed", 3, " \n"),
    1,
    ["download failed"],
  ],
  [
    "Instaloader authentication",
    new InstaloaderAuthenticationError(
      "login failed",
      3,
      "\nexpired session\n",
    ),
    1,
    ["login failed", "expired session"],
  ],
  [
    "Instaloader output",
    new InstaloaderOutputError("invalid output"),
    1,
    ["invalid output"],
  ],
  ["ordinary error", new Error("failed"), 1, ["failed"]],
  ["unknown error", { message: "ignored" }, 1, ["unknown error"]],
])(
  "renders %s on stderr and returns the CLI exit code",
  (_, error, exitCode, lines) => {
    using stderr = spyOn(console, "error").mockImplementation(() => {});

    expect(handleCliError(error, usage)).toBe(exitCode);
    expect(stderr.mock.calls).toEqual(lines.map((line) => [line]));
  },
);
