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

export type BtchConfig = {
  baseUrl: string;
  downloadDir: string;
  timeoutMs: number;
};

export type TikwmConfig = {
  baseUrl: string;
  downloadDir: string;
  timeoutMs: number;
};

export type InstaloaderConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
  username?: string;
  sessionFile?: string;
};

const defaultDownloadDir = ".";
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

export const defaultBtchConfig: BtchConfig = {
  baseUrl: "https://backend1.tioo.eu.org",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};

export const defaultTikwmConfig: TikwmConfig = {
  baseUrl: "https://www.tikwm.com",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};

export const defaultInstaloaderConfig: InstaloaderConfig = {
  binary: "instaloader",
  downloadDir: defaultDownloadDir,
  timeoutMs: defaultTimeoutMs,
};
