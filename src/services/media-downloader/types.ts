export type DownloadProvider = "auto" | "aria2c" | "yt-dlp";

export type BaseDownloadRequest = {
  url: string;
  outputDir?: string;
};

export type Aria2cDownloadRequest = BaseDownloadRequest & {
  fileName?: string;
};

export type YtDlpDownloadRequest = BaseDownloadRequest & {
  outputTemplate?: string;
};

export type DownloadRequest =
  | (BaseDownloadRequest & {
      provider?: "auto";
    })
  | (Aria2cDownloadRequest & {
      provider: "aria2c";
    })
  | (YtDlpDownloadRequest & {
      provider: "yt-dlp";
    });

export type Aria2cDownloadResult = {
  provider: "aria2c";
  outputDir: string;
  outputPath?: string;
  durationMs: number;
};

export type YtDlpDownloadResult = {
  provider: "yt-dlp";
  outputDir: string;
  outputPaths: string[];
  durationMs: number;
};

export type DownloadResult = Aria2cDownloadResult | YtDlpDownloadResult;

export type Aria2cDiagnostic = {
  name: "aria2c";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export type YtDlpDiagnostic = {
  name: "yt-dlp";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
  warnings: string[];
};
