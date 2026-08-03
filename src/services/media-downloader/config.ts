export type Aria2cConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
};

export type YtDlpConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
};

const defaultDownloadDir = "storage/downloads";
const defaultTimeoutMs = 30 * 60 * 1000;

export const defaultAria2cConfig: Aria2cConfig = {
  binary: "aria2c",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};

export const defaultYtDlpConfig: YtDlpConfig = {
  binary: "yt-dlp",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};
