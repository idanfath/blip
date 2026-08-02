import {
  defaultAria2cConfig,
  type Aria2cConfig,
} from "@src/services/media-downloader/index.ts";
import { readEnvironment, type Environment } from "./env.ts";

export type AppConfig = {
  mediaDownloader: {
    aria2c: Aria2cConfig;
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
    },
  };
}
