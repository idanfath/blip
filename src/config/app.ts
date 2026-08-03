import {
  defaultAria2cConfig,
  defaultInstaloaderConfig,
  defaultYtDlpConfig,
  type Aria2cConfig,
  type InstaloaderConfig,
  type YtDlpConfig,
} from "@src/services/media-downloader/index.ts";
import {
  defaultGNewsConfig,
  type NewsConfig,
} from "@src/services/news/index.ts";
import {
  defaultDiscordWebhookConfig,
  defaultTelegramBotConfig,
  type DiscordWebhookConfig,
  type TelegramBotConfig,
} from "@src/services/notifier/index.ts";
import {
  defaultSerperConfig,
  defaultTavilyConfig,
  type SearchConfig,
} from "@src/services/search/index.ts";
import { readEnvironment, type Environment } from "./env.ts";

export type AppConfig = {
  mediaDownloader: {
    aria2c: Aria2cConfig;
    instaloader: InstaloaderConfig;
    ytDlp: YtDlpConfig;
  };
  news: NewsConfig;
  notifier: {
    discord: DiscordWebhookConfig;
    telegram: TelegramBotConfig;
  };
  search: SearchConfig;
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
      instaloader: {
        ...defaultInstaloaderConfig,
        binary:
          parsed.instaloaderBinary ?? defaultInstaloaderConfig.binary,
        downloadDir:
          parsed.downloadDir ?? defaultInstaloaderConfig.downloadDir,
        sessionFile: parsed.instaloaderSessionFile,
        timeoutMs:
          parsed.instaloaderTimeoutMs ?? defaultInstaloaderConfig.timeoutMs,
        username: parsed.instaloaderUsername,
      },
      ytDlp: {
        ...defaultYtDlpConfig,
        binary: parsed.ytDlpBinary ?? defaultYtDlpConfig.binary,
        cookiesFile: parsed.ytDlpCookiesFile,
        downloadDir: parsed.downloadDir ?? defaultYtDlpConfig.downloadDir,
        timeoutMs: parsed.ytDlpTimeoutMs ?? defaultYtDlpConfig.timeoutMs,
      },
    },
    news: {
      defaultProvider: parsed.newsProvider,
      gnews: {
        ...defaultGNewsConfig,
        apiKey: parsed.gnewsApiKey,
        timeoutMs:
          parsed.gnewsTimeoutMs ?? defaultGNewsConfig.timeoutMs,
      },
    },
    notifier: {
      discord: {
        ...defaultDiscordWebhookConfig,
        timeoutMs:
          parsed.discordTimeoutMs ?? defaultDiscordWebhookConfig.timeoutMs,
        webhookUrl: parsed.discordWebhookUrl,
      },
      telegram: {
        ...defaultTelegramBotConfig,
        botToken: parsed.telegramBotToken,
        chatId: parsed.telegramChatId,
        timeoutMs:
          parsed.telegramTimeoutMs ?? defaultTelegramBotConfig.timeoutMs,
      },
    },
    search: {
      defaultProvider: parsed.searchProvider,
      serper: {
        ...defaultSerperConfig,
        apiKey: parsed.serperApiKey,
        timeoutMs:
          parsed.serperTimeoutMs ?? defaultSerperConfig.timeoutMs,
      },
      tavily: {
        ...defaultTavilyConfig,
        apiKey: parsed.tavilyApiKey,
        timeoutMs:
          parsed.tavilyTimeoutMs ?? defaultTavilyConfig.timeoutMs,
      },
    },
  };
}
