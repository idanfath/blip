import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import {
  Aria2cProvider,
  MediaDownloaderService,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
  const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);

  return {
    mediaDownloader: new MediaDownloaderService(aria2c, ytDlp),
  };
}

export type Blip = ReturnType<typeof createBlip>;
