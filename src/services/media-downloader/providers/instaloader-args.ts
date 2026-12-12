import type { MediaItemRange } from "../types.ts";

export type ResolvedAuth = {
  username?: string;
  sessionPath?: string;
};

export function buildArgs(
  shortcode: string,
  outputDir: string,
  auth: ResolvedAuth,
  options: {
    downloadMedia: boolean;
    writeMetadata: boolean;
    itemRange?: MediaItemRange;
  },
): string[] {
  const args = [
    "--quiet",
    "--no-captions",
    "--no-video-thumbnails",
    "--no-profile-pic",
    "--sanitize-paths",
    "--dirname-pattern",
    outputDir,
    "--filename-pattern",
    shortcode,
  ];

  if (!options.downloadMedia) {
    args.push("--no-pictures", "--no-videos");
  }

  if (options.writeMetadata) {
    args.push("--no-compress-json");
  } else {
    args.push("--no-metadata-json");
  }

  if (options.itemRange) {
    const { start, end } = options.itemRange;
    args.push("--slide", start === end ? String(start) : `${start}-${end}`);
  }

  if (auth.username && auth.sessionPath) {
    args.push("--login", auth.username, "--sessionfile", auth.sessionPath);
  }

  args.push("--", `-${shortcode}`);
  return args;
}

export function extractInstagramShortcode(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("a valid Instagram post URL is required");
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segments = url.pathname.split("/").filter(Boolean);
  const type = segments[0]?.toLowerCase();
  const shortcode = segments[1];

  if (
    (host !== "instagram.com" && !host.endsWith(".instagram.com")) ||
    !["p", "reel", "tv"].includes(type ?? "") ||
    !shortcode ||
    !/^[A-Za-z0-9_-]+$/.test(shortcode)
  ) {
    throw new TypeError(
      "Instaloader supports single Instagram /p/, /reel/, and /tv/ URLs",
    );
  }

  return shortcode;
}
