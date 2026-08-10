export {
  defaultAria2cConfig,
  defaultBtchConfig,
  defaultInstaloaderConfig,
  defaultYtDlpConfig,
} from "./config.ts";
export type {
  Aria2cConfig,
  BtchConfig,
  InstaloaderConfig,
  YtDlpConfig,
} from "./config.ts";
export {
  Aria2cNotFoundError,
  Aria2cProcessError,
  InstaloaderAuthenticationError,
  InstaloaderNotFoundError,
  InstaloaderOutputError,
  InstaloaderProcessError,
  YtDlpNotFoundError,
  YtDlpProcessError,
} from "./errors.ts";
export { Aria2cProvider } from "./providers/aria2c.ts";
export { BtchProvider, detectBtchPlatform } from "./providers/btch.ts";
export { InstaloaderProvider } from "./providers/instaloader.ts";
export { YtDlpProvider } from "./providers/yt-dlp.ts";
export {
  isInstagramPostUrl,
  isYouTubeVideoUrl,
  MediaDownloaderService,
  selectDownloadProvider,
} from "./service.ts";
export {
  btchPlatforms,
  downloadProviders,
  defaultInstaloaderMetadataFields,
  defaultYtDlpMetadataFields,
  instaloaderMetadataFields,
  ytDlpMetadataFields,
} from "./types.ts";
export type {
  Aria2cDiagnostic,
  Aria2cDownloadRequest,
  Aria2cDownloadResult,
  BaseDownloadRequest,
  BtchDownloadRequest,
  BtchDownloadResult,
  BtchMetadata,
  BtchMetadataRequest,
  BtchMetadataResult,
  BtchPlatform,
  BtchSpotifyFormat,
  BtchSpotifyMetadata,
  BtchThreadsMediaItem,
  BtchThreadsMetadata,
  BtchXiaohongshuAuthor,
  BtchXiaohongshuDownload,
  BtchXiaohongshuEngagement,
  BtchXiaohongshuMetadata,
  DownloadProvider,
  DownloadRequest,
  DownloadResult,
  InstaloaderDiagnostic,
  InstaloaderDownloadRequest,
  InstaloaderDownloadResult,
  InstaloaderLocation,
  InstaloaderMediaItem,
  InstaloaderMetadata,
  InstaloaderMetadataField,
  InstaloaderMetadataOptions,
  InstaloaderMetadataRequest,
  InstaloaderMetadataResult,
  YtDlpComment,
  YtDlpDiagnostic,
  YtDlpDownloadRequest,
  YtDlpDownloadResult,
  YtDlpFormat,
  YtDlpMetadata,
  YtDlpMetadataField,
  YtDlpMetadataOptions,
  YtDlpMetadataRequest,
  YtDlpMetadataResult,
} from "./types.ts";
