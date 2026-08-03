import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import {
  Aria2cProvider,
  InstaloaderProvider,
  MediaDownloaderService,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
  const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
  const instaloader = new InstaloaderProvider(
    config.mediaDownloader.instaloader,
  );

  return {
    mediaDownloader: new MediaDownloaderService(aria2c, ytDlp, instaloader),
  };
}

export type Blip = ReturnType<typeof createBlip>;
