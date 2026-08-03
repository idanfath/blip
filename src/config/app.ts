import {
  defaultAria2cConfig,
  defaultYtDlpConfig,
  type Aria2cConfig,
  type YtDlpConfig,
} from "@src/services/media-downloader/index.ts";
import { readEnvironment, type Environment } from "./env.ts";

export type AppConfig = {
  mediaDownloader: {
    aria2c: Aria2cConfig;
    ytDlp: YtDlpConfig;
  };
};

export function createAppConfig(environment?: Environment): AppConfig {
  const parsed = readEnvironment(environment);

  return {
    mediaDownloader: {
      aria2c: {
        ...defaultAria2cConfig,
        binary: parsed.aria2cBinary ?? defaultAria2cConfig.binary,
        downloadDir: parsed.downloadDir ?? defaultAria2cConfig.downloadDir,
        timeoutMs: parsed.aria2cTimeoutMs ?? defaultAria2cConfig.timeoutMs,
      },
      ytDlp: {
        ...defaultYtDlpConfig,
        binary: parsed.ytDlpBinary ?? defaultYtDlpConfig.binary,
        downloadDir: parsed.downloadDir ?? defaultYtDlpConfig.downloadDir,
        timeoutMs: parsed.ytDlpTimeoutMs ?? defaultYtDlpConfig.timeoutMs,
      },
    },
  };
}
