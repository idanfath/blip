export type Aria2cConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
};

export type YtDlpConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
  maxResolution: number;
  commentLimit: number;
  cookiesFile?: string;
};

export type InstaloaderConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
  username?: string;
  sessionFile?: string;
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
  maxResolution: 1080,
  commentLimit: 100,
};

export const defaultInstaloaderConfig: InstaloaderConfig = {
  binary: "instaloader",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};
