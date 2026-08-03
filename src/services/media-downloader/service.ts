import type { Aria2cProvider } from "./providers/aria2c.ts";
import type { InstaloaderProvider } from "./providers/instaloader.ts";
import type { YtDlpProvider } from "./providers/yt-dlp.ts";
import type {
  Aria2cDownloadRequest,
  DownloadProvider,
  DownloadRequest,
  DownloadResult,
  InstaloaderDownloadRequest,
  YtDlpDownloadRequest,
} from "./types.ts";

type Aria2cCapability = Pick<Aria2cProvider, "config" | "diagnose" | "download">;
type YtDlpCapability = Pick<
  YtDlpProvider,
  "config" | "diagnose" | "download" | "getMetadata"
>;
type InstaloaderCapability = Pick<
  InstaloaderProvider,
  "config" | "diagnose" | "download" | "getMetadata"
>;

export class MediaDownloaderService {
  constructor(
    readonly aria2c: Aria2cCapability,
    readonly ytDlp: YtDlpCapability,
    readonly instaloader: InstaloaderCapability,
  ) {}

  async download(request: DownloadRequest): Promise<DownloadResult> {
    const provider = selectDownloadProvider(request);
    const common = {
      url: request.url,
      outputDir: request.outputDir,
    };

    if (provider === "aria2c") {
      const aria2cRequest: Aria2cDownloadRequest = {
        ...common,
        fileName: request.provider === "aria2c" ? request.fileName : undefined,
      };
      return this.aria2c.download(aria2cRequest);
    }

    if (provider === "instaloader") {
      const instaloaderRequest: InstaloaderDownloadRequest = {
        ...common,
        writeMetadata:
          request.provider === "instaloader" ? request.writeMetadata : undefined,
        metadataFields:
          request.provider === "instaloader" ? request.metadataFields : undefined,
        username:
          request.provider === "instaloader" ? request.username : undefined,
        sessionFile:
          request.provider === "instaloader" ? request.sessionFile : undefined,
      };
      return this.instaloader.download(instaloaderRequest);
    }

    const ytDlpRequest: YtDlpDownloadRequest = {
      ...common,
      outputTemplate:
        request.provider === "yt-dlp" ? request.outputTemplate : undefined,
      maxResolution:
        request.provider === "yt-dlp" ? request.maxResolution : undefined,
      writeMetadata:
        request.provider === "yt-dlp" ? request.writeMetadata : undefined,
      metadataFields:
        request.provider === "yt-dlp" ? request.metadataFields : undefined,
      includeComments:
        request.provider === "yt-dlp" ? request.includeComments : undefined,
      commentLimit:
        request.provider === "yt-dlp" ? request.commentLimit : undefined,
      cookiesFile:
        request.provider === "yt-dlp" ? request.cookiesFile : undefined,
    };
    return this.ytDlp.download(ytDlpRequest);
  }
}

export function selectDownloadProvider(
  request: DownloadRequest,
): Exclude<DownloadProvider, "auto"> {
  if (request.provider && request.provider !== "auto") {
    return request.provider;
  }

  if (isInstagramPostUrl(request.url)) {
    return "instaloader";
  }

  return isYouTubeVideoUrl(request.url) ? "yt-dlp" : "aria2c";
}

export function isInstagramPostUrl(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segments = url.pathname.split("/").filter(Boolean);
  const type = segments[0]?.toLowerCase();
  const shortcode = segments[1];

  return (
    (host === "instagram.com" || host.endsWith(".instagram.com")) &&
    ["p", "reel", "tv"].includes(type ?? "") &&
    Boolean(shortcode && /^[A-Za-z0-9_-]+$/.test(shortcode))
  );
}

export function isYouTubeVideoUrl(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const segments = path.split("/").filter(Boolean);

  if (host === "youtu.be") {
    return Boolean(segments[0]);
  }

  if (host === "youtube-nocookie.com") {
    return segments[0] === "embed" && Boolean(segments[1]);
  }

  if (host !== "youtube.com" && !host.endsWith(".youtube.com")) {
    return false;
  }

  if (path === "/watch") {
    return Boolean(url.searchParams.get("v"));
  }

  return (
    ["embed", "live", "shorts"].includes(segments[0] ?? "") &&
    Boolean(segments[1])
  );
}
