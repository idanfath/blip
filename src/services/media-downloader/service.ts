import type { Aria2cProvider } from "./providers/aria2c.ts";
import { detectBtchPlatform, type BtchProvider } from "./providers/btch.ts";
import type { InstaloaderProvider } from "./providers/instaloader.ts";
import type { YtDlpProvider } from "./providers/yt-dlp.ts";
import { isTikTokPostUrl, type TikwmProvider } from "./providers/tikwm.ts";
import type {
  Aria2cDownloadRequest,
  BtchDownloadRequest,
  DownloadProvider,
  DownloadRequest,
  DownloadResult,
  InstaloaderDownloadRequest,
  TikwmDownloadRequest,
  YtDlpDownloadRequest,
} from "./types.ts";

type Aria2cCapability = Pick<
  Aria2cProvider,
  "config" | "diagnose" | "download"
>;
type BtchCapability = Pick<BtchProvider, "config" | "download" | "getMetadata">;
type YtDlpCapability = Pick<
  YtDlpProvider,
  "config" | "diagnose" | "download" | "getMetadata"
>;
type InstaloaderCapability = Pick<
  InstaloaderProvider,
  "config" | "diagnose" | "download" | "getMetadata"
>;
type TikwmCapability = Pick<
  TikwmProvider,
  "config" | "download" | "getMetadata"
>;

export class MediaDownloaderService {
  constructor(
    readonly aria2c: Aria2cCapability,
    readonly ytDlp: YtDlpCapability,
    readonly instaloader: InstaloaderCapability,
    readonly btch: BtchCapability,
    readonly tikwm: TikwmCapability,
  ) {}

  async download(request: DownloadRequest): Promise<DownloadResult> {
    const provider = selectDownloadProvider(request);
    const itemSelection =
      "itemSelection" in request ? request.itemSelection : undefined;
    const itemExclusion =
      "itemExclusion" in request ? request.itemExclusion : undefined;
    const hasItemFilter =
      itemSelection !== undefined || itemExclusion !== undefined;

    if (hasItemFilter && !supportsMediaItemSelection(provider, request.url)) {
      throw new TypeError(
        "item selection is supported only for Instagram, Threads, and TikTok photo downloads",
      );
    }

    const itemOptions = {
      ...(itemSelection ? { itemSelection } : {}),
      ...(itemExclusion ? { itemExclusion } : {}),
    };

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
          request.provider === "instaloader"
            ? request.writeMetadata
            : undefined,
        metadataFields:
          request.provider === "instaloader"
            ? request.metadataFields
            : undefined,
        username:
          request.provider === "instaloader" ? request.username : undefined,
        sessionFile:
          request.provider === "instaloader" ? request.sessionFile : undefined,
        ...itemOptions,
      };
      return this.instaloader.download(instaloaderRequest);
    }

    if (provider === "btch") {
      const btchRequest: BtchDownloadRequest = {
        ...common,
        writeMetadata:
          request.provider === "btch" ? request.writeMetadata : undefined,
        ...itemOptions,
      };
      return this.btch.download(btchRequest);
    }

    if (provider === "tikwm") {
      const tikwmRequest: TikwmDownloadRequest = {
        ...common,
        videoQuality:
          request.provider === "tikwm" ? request.videoQuality : undefined,
        writeMetadata:
          request.provider === "tikwm" ? request.writeMetadata : undefined,
        downloadMusic:
          request.provider === "tikwm" ? request.downloadMusic : undefined,
        musicOnly: request.provider === "tikwm" ? request.musicOnly : undefined,
        ...itemOptions,
      };
      return this.tikwm.download(tikwmRequest);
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

function supportsMediaItemSelection(
  provider: Exclude<DownloadProvider, "auto">,
  url: string,
): boolean {
  return (
    (provider === "instaloader" && isInstagramPostUrl(url)) ||
    (provider === "btch" && detectBtchPlatform(url) === "threads") ||
    (provider === "tikwm" && isTikTokPostUrl(url))
  );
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

  if (detectBtchPlatform(request.url)) {
    return "btch";
  }

  if (isTikTokPostUrl(request.url)) {
    return "tikwm";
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
