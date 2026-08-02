import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import { Aria2cProvider } from "@src/services/media-downloader/index.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  return {
    mediaDownloader: {
      aria2c: new Aria2cProvider(config.mediaDownloader.aria2c),
    },
  };
}

export type Blip = ReturnType<typeof createBlip>;
