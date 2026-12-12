import { resolve } from "node:path";
import type { ProcessResult } from "@src/shared/process/types.ts";
import { YtDlpProcessError } from "../errors.ts";
import { isRecord } from "./yt-dlp-metadata.ts";

export const metadataPrefix = "__BLIP_METADATA__";
export const outputPathPrefix = "__BLIP_PATH__";

export function parseDownloadOutput(
  result: ProcessResult,
  expectMetadata: boolean,
): {
  outputPaths: string[];
  rawMetadata?: Record<string, unknown>;
} {
  const outputPaths: string[] = [];
  let rawMetadata: Record<string, unknown> | undefined;

  for (const line of result.stdout.split(/\r?\n/)) {
    if (line.startsWith(outputPathPrefix)) {
      outputPaths.push(resolve(line.slice(outputPathPrefix.length)));
      continue;
    }

    if (line.startsWith(metadataPrefix)) {
      rawMetadata = parseMetadataJson(
        line.slice(metadataPrefix.length),
        result,
      );
    }
  }

  if (outputPaths.length === 0) {
    throw new YtDlpProcessError(
      "yt-dlp completed without reporting an output path",
      result.exitCode,
      result.stderr,
    );
  }

  if (expectMetadata && !rawMetadata) {
    throw new YtDlpProcessError(
      "yt-dlp completed without reporting metadata",
      result.exitCode,
      result.stderr,
    );
  }

  return { outputPaths, rawMetadata };
}

export function parseMetadataJson(
  value: string,
  result: ProcessResult,
): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new YtDlpProcessError(
      "yt-dlp returned invalid metadata JSON",
      result.exitCode,
      result.stderr,
    );
  }

  if (!isRecord(parsed) || parsed._type === "playlist") {
    throw new YtDlpProcessError(
      "yt-dlp returned unsupported metadata JSON",
      result.exitCode,
      result.stderr,
    );
  }

  return parsed;
}
