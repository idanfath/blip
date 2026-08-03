import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import {
  Aria2cProvider,
  InstaloaderProvider,
  MediaDownloaderService,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";
import {
  DiscordWebhookProvider,
  NotifierService,
  TelegramBotProvider,
} from "@src/services/notifier/index.ts";
import { QrService } from "@src/services/qr/index.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
  const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
  const instaloader = new InstaloaderProvider(
    config.mediaDownloader.instaloader,
  );
  const discord = new DiscordWebhookProvider(config.notifier.discord);
  const telegram = new TelegramBotProvider(config.notifier.telegram);

  return {
    mediaDownloader: new MediaDownloaderService(aria2c, ytDlp, instaloader),
    notifier: new NotifierService(discord, telegram),
    qr: new QrService(),
  };
}

export type Blip = ReturnType<typeof createBlip>;
