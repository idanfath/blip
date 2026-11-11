import { resolve } from "node:path";

import {
  createDefaultSqliteDatabasePath,
  defaultSqliteDatabaseConfig,
} from "@src/shared/database/sqlite.ts";
import type { SqliteDatabaseConfig } from "@src/shared/database/types.ts";
import {
  defaultAudioPlayerConfig,
  type AudioPlayerConfig,
} from "@src/services/audio-player/index.ts";
import {
  defaultGhostscriptConfig,
  defaultLibreOfficeConfig,
  defaultPdfcpuConfig,
  type DocumentProcessorConfig,
} from "@src/services/document-processor/index.ts";
import {
  defaultExaFetchConfig,
  defaultFetchCacheTtlMs,
  defaultTavilyFetchConfig,
  type FetchConfig,
} from "@src/services/fetch/index.ts";
import {
  defaultImageConfig,
  type ImageConfig,
} from "@src/services/image/index.ts";
import {
  defaultAria2cConfig,
  defaultBtchConfig,
  defaultInstaloaderConfig,
  defaultTikwmConfig,
  defaultYtDlpConfig,
  type Aria2cConfig,
  type BtchConfig,
  type InstaloaderConfig,
  type TikwmConfig,
  type YtDlpConfig,
} from "@src/services/media-downloader/index.ts";
import {
  defaultFfmpegConfig,
  defaultLibheifConfig,
  defaultRemoveBgConfig,
  type MediaProcessorConfig,
} from "@src/services/media-processor/index.ts";
import {
  defaultCurrentsConfig,
  defaultGNewsConfig,
  defaultNewsCacheTtlMs,
  defaultNewsDataConfig,
  type NewsConfig,
} from "@src/services/news/index.ts";
import {
  defaultDiscordWebhookConfig,
  defaultTelegramBotConfig,
  type DiscordWebhookConfig,
  type TelegramBotConfig,
} from "@src/services/notifier/index.ts";
import {
  defaultLlamaParseConfig,
  defaultMarkItDownConfig,
  defaultPaddleOcrConfig,
  type ParserConfig,
} from "@src/services/parser/index.ts";
import {
  defaultExaConfig,
  defaultSearchCacheTtlMs,
  defaultSerperConfig,
  defaultTavilyConfig,
  type SearchConfig,
} from "@src/services/search/index.ts";
import {
  createDefaultScriptRegistryConfig,
  type ScriptRegistryConfig,
} from "@src/services/script-registry/index.ts";
import {
  defaultGroqSpeechToTextConfig,
  defaultNineRouterSpeechToTextConfig,
  type SpeechToTextConfig,
} from "@src/services/speech-to-text/index.ts";
import {
  defaultTextToSpeechConfig,
  defaultTextToSpeechModelCatalogCacheTtlMs,
  type TextToSpeechConfig,
} from "@src/services/text-to-speech/index.ts";
import {
  defaultGoogleWebTranslationConfig,
  type GoogleWebTranslationConfig,
} from "@src/services/translation/index.ts";
import {
  defaultVideoConfig,
  type VideoConfig,
} from "@src/services/video/index.ts";
import {
  defaultOpenMeteoConfig,
  defaultWeatherCacheTtlMs,
  defaultWeatherApiConfig,
  type WeatherConfig,
} from "@src/services/weather/index.ts";
import { readEnvironment, type Environment } from "./env.ts";
import { readRuntimeEnvironment } from "./runtime-env.ts";

export type AppConfig = {
  audioPlayer: AudioPlayerConfig;
  database: SqliteDatabaseConfig;
  documentProcessor: DocumentProcessorConfig;
  fetch: FetchConfig;
  image: ImageConfig;
  mediaDownloader: {
    aria2c: Aria2cConfig;
    btch: BtchConfig;
    instaloader: InstaloaderConfig;
    tikwm: TikwmConfig;
    ytDlp: YtDlpConfig;
  };
  mediaProcessor: MediaProcessorConfig;
  news: NewsConfig;
  notifier: {
    discord: DiscordWebhookConfig;
    telegram: TelegramBotConfig;
  };
  parser: ParserConfig;
  search: SearchConfig;
  scriptRegistry: ScriptRegistryConfig;
  speechToText: SpeechToTextConfig;
  textToSpeech: TextToSpeechConfig;
  translation: GoogleWebTranslationConfig;
  video: VideoConfig;
  weather: WeatherConfig;
};

export function createAppConfig(environment?: Environment): AppConfig {
  const source = environment ?? readRuntimeEnvironment();
  const parsed = readEnvironment(source);
  const scriptRegistry = createDefaultScriptRegistryConfig(source);

  return {
    audioPlayer: {
      ...defaultAudioPlayerConfig,
      binary: parsed.audioPlayerBinary ?? defaultAudioPlayerConfig.binary,
      timeoutMs:
        parsed.audioPlayerTimeoutMs ?? defaultAudioPlayerConfig.timeoutMs,
    },
    database: {
      path: parsed.databasePath ?? createDefaultSqliteDatabasePath(source),
      busyTimeoutMs:
        parsed.databaseBusyTimeoutMs ??
        defaultSqliteDatabaseConfig.busyTimeoutMs,
    },
    documentProcessor: {
      ghostscript: {
        binary: parsed.ghostscriptBinary ?? defaultGhostscriptConfig.binary,
        timeoutMs:
          parsed.ghostscriptTimeoutMs ?? defaultGhostscriptConfig.timeoutMs,
      },
      libreoffice: {
        binary: parsed.libreOfficeBinary ?? defaultLibreOfficeConfig.binary,
        timeoutMs:
          parsed.libreOfficeTimeoutMs ?? defaultLibreOfficeConfig.timeoutMs,
      },
      pdfcpu: {
        binary: parsed.pdfcpuBinary ?? defaultPdfcpuConfig.binary,
        timeoutMs: parsed.pdfcpuTimeoutMs ?? defaultPdfcpuConfig.timeoutMs,
      },
    },
    fetch: {
      defaultProvider: parsed.fetchProvider,
      cacheTtlMs: parsed.fetchCacheTtlMs ?? defaultFetchCacheTtlMs,
      exa: {
        ...defaultExaFetchConfig,
        apiKey: parsed.exaApiKey,
        timeoutMs: parsed.exaTimeoutMs ?? defaultExaFetchConfig.timeoutMs,
      },
      tavily: {
        ...defaultTavilyFetchConfig,
        apiKey: parsed.tavilyApiKey,
        timeoutMs: parsed.tavilyTimeoutMs ?? defaultTavilyFetchConfig.timeoutMs,
      },
    },
    image: {
      outputDir: parsed.imageOutputDir ?? defaultImageConfig.outputDir,
      vertex: {
        ...defaultImageConfig.vertex,
        apiKey: parsed.bifrostApiKey,
        baseUrl: parsed.bifrostBaseUrl ?? defaultImageConfig.vertex.baseUrl,
        defaultModel:
          parsed.vertexImageModel ?? defaultImageConfig.vertex.defaultModel,
        timeoutMs:
          parsed.vertexImageTimeoutMs ?? defaultImageConfig.vertex.timeoutMs,
      },
    },
    video: {
      outputDir: parsed.videoOutputDir ?? defaultVideoConfig.outputDir,
      vertex: {
        ...defaultVideoConfig.vertex,
        apiKey: parsed.bifrostApiKey,
        baseUrl: parsed.bifrostBaseUrl ?? defaultVideoConfig.vertex.baseUrl,
        defaultModel:
          parsed.vertexVideoModel ?? defaultVideoConfig.vertex.defaultModel,
        timeoutMs:
          parsed.vertexVideoTimeoutMs ?? defaultVideoConfig.vertex.timeoutMs,
      },
    },
    mediaDownloader: {
      aria2c: {
        ...defaultAria2cConfig,
        binary: parsed.aria2cBinary ?? defaultAria2cConfig.binary,
        downloadDir: parsed.downloadDir ?? defaultAria2cConfig.downloadDir,
        timeoutMs: parsed.aria2cTimeoutMs ?? defaultAria2cConfig.timeoutMs,
      },
      btch: {
        ...defaultBtchConfig,
        downloadDir: parsed.downloadDir ?? defaultBtchConfig.downloadDir,
        timeoutMs: parsed.btchTimeoutMs ?? defaultBtchConfig.timeoutMs,
      },
      instaloader: {
        ...defaultInstaloaderConfig,
        binary: parsed.instaloaderBinary ?? defaultInstaloaderConfig.binary,
        downloadDir: parsed.downloadDir ?? defaultInstaloaderConfig.downloadDir,
        sessionFile: parsed.instaloaderSessionFile,
        timeoutMs:
          parsed.instaloaderTimeoutMs ?? defaultInstaloaderConfig.timeoutMs,
        username: parsed.instaloaderUsername,
      },
      tikwm: {
        ...defaultTikwmConfig,
        downloadDir: parsed.downloadDir ?? defaultTikwmConfig.downloadDir,
        timeoutMs: parsed.tikwmTimeoutMs ?? defaultTikwmConfig.timeoutMs,
      },
      ytDlp: {
        ...defaultYtDlpConfig,
        binary: parsed.ytDlpBinary ?? defaultYtDlpConfig.binary,
        cookiesFile: parsed.ytDlpCookiesFile,
        downloadDir: parsed.downloadDir ?? defaultYtDlpConfig.downloadDir,
        timeoutMs: parsed.ytDlpTimeoutMs ?? defaultYtDlpConfig.timeoutMs,
      },
    },
    mediaProcessor: {
      defaultBackgroundRemovalProvider: parsed.backgroundRemovalProvider,
      ffmpeg: {
        binary: parsed.ffmpegBinary ?? defaultFfmpegConfig.binary,
        probeBinary: parsed.ffprobeBinary ?? defaultFfmpegConfig.probeBinary,
        timeoutMs: parsed.ffmpegTimeoutMs ?? defaultFfmpegConfig.timeoutMs,
      },
      libheif: {
        decoderBinary:
          parsed.libheifDecoderBinary ?? defaultLibheifConfig.decoderBinary,
        encoderBinary:
          parsed.libheifEncoderBinary ?? defaultLibheifConfig.encoderBinary,
        timeoutMs: parsed.libheifTimeoutMs ?? defaultLibheifConfig.timeoutMs,
      },
      removebg: {
        ...defaultRemoveBgConfig,
        apiKey: parsed.removeBgApiKey,
        timeoutMs: parsed.removeBgTimeoutMs ?? defaultRemoveBgConfig.timeoutMs,
      },
    },
    news: {
      defaultLanguage: parsed.newsLanguage,
      defaultCountry: parsed.newsCountry,
      defaultProvider: parsed.newsProvider,
      cacheTtlMs: parsed.newsCacheTtlMs ?? defaultNewsCacheTtlMs,
      gnews: {
        ...defaultGNewsConfig,
        apiKey: parsed.gnewsApiKey,
        timeoutMs: parsed.gnewsTimeoutMs ?? defaultGNewsConfig.timeoutMs,
      },
      currents: {
        ...defaultCurrentsConfig,
        apiKey: parsed.currentsApiKey,
        timeoutMs: parsed.currentsTimeoutMs ?? defaultCurrentsConfig.timeoutMs,
      },
      newsdata: {
        ...defaultNewsDataConfig,
        apiKey: parsed.newsDataApiKey,
        timeoutMs: parsed.newsDataTimeoutMs ?? defaultNewsDataConfig.timeoutMs,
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
    parser: {
      defaultProvider: parsed.parserProvider,
      llamaparse: {
        ...defaultLlamaParseConfig,
        apiKey: parsed.llamaCloudApiKey,
      },
      markitdown: {
        binary: parsed.markItDownBinary ?? defaultMarkItDownConfig.binary,
        timeoutMs:
          parsed.markItDownTimeoutMs ?? defaultMarkItDownConfig.timeoutMs,
      },
      paddleocr: {
        ...defaultPaddleOcrConfig,
        accessToken: parsed.baiduAiStudioAccessToken,
      },
    },
    search: {
      defaultProvider: parsed.searchProvider,
      cacheTtlMs: parsed.searchCacheTtlMs ?? defaultSearchCacheTtlMs,
      exa: {
        ...defaultExaConfig,
        apiKey: parsed.exaApiKey,
        timeoutMs: parsed.exaTimeoutMs ?? defaultExaConfig.timeoutMs,
      },
      serper: {
        ...defaultSerperConfig,
        apiKey: parsed.serperApiKey,
        timeoutMs: parsed.serperTimeoutMs ?? defaultSerperConfig.timeoutMs,
      },
      tavily: {
        ...defaultTavilyConfig,
        apiKey: parsed.tavilyApiKey,
        timeoutMs: parsed.tavilyTimeoutMs ?? defaultTavilyConfig.timeoutMs,
      },
    },
    scriptRegistry: {
      ...scriptRegistry,
      rootDir: parsed.scriptDir
        ? resolve(parsed.scriptDir)
        : scriptRegistry.rootDir,
    },
    speechToText: {
      defaultProvider: parsed.speechToTextProvider,
      groq: {
        ...defaultGroqSpeechToTextConfig,
        apiKey: parsed.groqApiKey,
        defaultModel:
          parsed.groqSttModel ?? defaultGroqSpeechToTextConfig.defaultModel,
        timeoutMs:
          parsed.groqSttTimeoutMs ?? defaultGroqSpeechToTextConfig.timeoutMs,
      },
      nineRouter: {
        ...defaultNineRouterSpeechToTextConfig,
        apiKey: parsed.nineRouterApiKey,
        baseUrl:
          parsed.nineRouterBaseUrl ??
          defaultNineRouterSpeechToTextConfig.baseUrl,
        defaultModel: parsed.nineRouterSttModel,
        timeoutMs:
          parsed.nineRouterSttTimeoutMs ??
          defaultNineRouterSpeechToTextConfig.timeoutMs,
      },
    },
    textToSpeech: {
      ...defaultTextToSpeechConfig,
      defaultProvider: parsed.textToSpeechProvider,
      modelCatalogCacheTtlMs:
        parsed.textToSpeechModelCacheTtlMs ??
        defaultTextToSpeechModelCatalogCacheTtlMs,
      outputDir:
        parsed.textToSpeechOutputDir ?? defaultTextToSpeechConfig.outputDir,
      deepgram: {
        ...defaultTextToSpeechConfig.deepgram,
        apiKey: parsed.deepgramApiKey,
        defaultModel:
          parsed.deepgramTtsModel ??
          defaultTextToSpeechConfig.deepgram.defaultModel,
        timeoutMs:
          parsed.deepgramTtsTimeoutMs ??
          defaultTextToSpeechConfig.deepgram.timeoutMs,
      },
      nineRouter: {
        ...defaultTextToSpeechConfig.nineRouter,
        apiKey: parsed.nineRouterApiKey,
        baseUrl:
          parsed.nineRouterBaseUrl ??
          defaultTextToSpeechConfig.nineRouter.baseUrl,
        defaultModel: parsed.nineRouterTtsModel,
        timeoutMs:
          parsed.nineRouterTtsTimeoutMs ??
          defaultTextToSpeechConfig.nineRouter.timeoutMs,
      },
    },
    translation: {
      ...defaultGoogleWebTranslationConfig,
      timeoutMs:
        parsed.googleTranslateTimeoutMs ??
        defaultGoogleWebTranslationConfig.timeoutMs,
    },
    weather: {
      defaultLocation: parsed.weatherLocation,
      defaultProvider: parsed.weatherProvider,
      cacheTtlMs: parsed.weatherCacheTtlMs ?? defaultWeatherCacheTtlMs,
      openMeteo: {
        ...defaultOpenMeteoConfig,
        apiKey: parsed.openMeteoApiKey,
        timeoutMs:
          parsed.openMeteoTimeoutMs ?? defaultOpenMeteoConfig.timeoutMs,
      },
      weatherApi: {
        ...defaultWeatherApiConfig,
        apiKey: parsed.weatherApiKey,
        timeoutMs:
          parsed.weatherApiTimeoutMs ?? defaultWeatherApiConfig.timeoutMs,
      },
    },
  };
}
