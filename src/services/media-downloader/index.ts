export { defaultAria2cConfig, defaultYtDlpConfig } from "./config.ts";
export type { Aria2cConfig, YtDlpConfig } from "./config.ts";
export {
  Aria2cNotFoundError,
  Aria2cProcessError,
  YtDlpNotFoundError,
  YtDlpProcessError,
} from "./errors.ts";
export { Aria2cProvider } from "./providers/aria2c.ts";
export { YtDlpProvider } from "./providers/yt-dlp.ts";
export {
  isYouTubeVideoUrl,
  MediaDownloaderService,
  selectDownloadProvider,
} from "./service.ts";
export type {
  Aria2cDiagnostic,
  Aria2cDownloadRequest,
  Aria2cDownloadResult,
  BaseDownloadRequest,
  DownloadProvider,
  DownloadRequest,
  DownloadResult,
  YtDlpDiagnostic,
  YtDlpDownloadRequest,
  YtDlpDownloadResult,
} from "./types.ts";
