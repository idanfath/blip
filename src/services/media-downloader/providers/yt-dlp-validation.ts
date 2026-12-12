import { basename, isAbsolute, resolve } from "node:path";
import type { YtDlpMetadataField } from "../types.ts";

export function validateMetadataOptions(
  request: {
    metadataFields?: readonly YtDlpMetadataField[];
    includeComments?: boolean;
    commentLimit?: number;
  },
  metadataEnabled: boolean,
): void {
  const hasMetadataOptions =
    request.metadataFields !== undefined ||
    request.includeComments === true ||
    request.commentLimit !== undefined;

  if (hasMetadataOptions && !metadataEnabled) {
    throw new TypeError("metadata options require metadata output");
  }

  if (request.commentLimit !== undefined && !request.includeComments) {
    throw new TypeError("comment limit requires comments");
  }

  if (
    request.metadataFields?.includes("comments") &&
    !request.includeComments
  ) {
    throw new TypeError("the comments metadata field requires comments");
  }
}

export function validateUrl(value: string): string {
  const url = value.trim();

  if (!url) {
    throw new TypeError("media URL is required");
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError("media URL must be a valid HTTP or HTTPS URL");
  }

  if (!parsed.hostname || !["http:", "https:"].includes(parsed.protocol)) {
    throw new TypeError("media URL must use HTTP or HTTPS");
  }

  if (isKnownYouTubeCollectionUrl(url)) {
    throw new TypeError("YouTube playlist and channel URLs are not supported");
  }

  return url;
}

function isKnownYouTubeCollectionUrl(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (
    host !== "youtube.com" &&
    host !== "youtube-nocookie.com" &&
    !host.endsWith(".youtube.com")
  ) {
    return false;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  const firstSegment = segments[0]?.toLowerCase();

  if (
    host === "youtube-nocookie.com" &&
    firstSegment === "embed" &&
    segments[1]
  ) {
    return false;
  }

  if (
    url.searchParams.get("v") ||
    (["embed", "live", "shorts", "clip"].includes(firstSegment ?? "") &&
      segments[1])
  ) {
    return false;
  }

  if (url.searchParams.get("list")) {
    return true;
  }

  return (
    firstSegment === undefined ||
    firstSegment.startsWith("@") ||
    [
      "browse",
      "c",
      "channel",
      "feed",
      "hashtag",
      "playlist",
      "results",
      "user",
    ].includes(firstSegment)
  );
}

export function validatePositiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive integer`);
  }

  return value;
}

export function validateOutputDir(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError("metadata output directory must not be empty");
  }

  return resolve(normalized);
}

export function validateOutputTemplate(outputTemplate: string): string {
  const value = outputTemplate.trim();

  if (
    !value ||
    value === "." ||
    value === ".." ||
    value === "-" ||
    isAbsolute(value) ||
    basename(value) !== value ||
    value.includes("\\")
  ) {
    throw new TypeError(
      "output template must be a file name template without a path",
    );
  }

  return value;
}
