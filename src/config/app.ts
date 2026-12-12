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

  function withDownloadDefaults<
    T extends { downloadDir: string; timeoutMs: number },
  >(defaults: T, timeoutMs: number | undefined) {
    return {
      ...defaults,
      downloadDir: parsed.downloadDir ?? defaults.downloadDir,
      timeoutMs: timeoutMs ?? defaults.timeoutMs,
    };
  }

  return {
    audioPlayer: {
      ...defaultAudioPlayerConfig,
      ...binaryConfig(
        defaultAudioPlayerConfig,
        parsed.audioPlayerBinary,
        parsed.audioPlayerTimeoutMs,
      ),
    },
    database: {
      path: parsed.databasePath ?? createDefaultSqliteDatabasePath(source),
      busyTimeoutMs:
        parsed.databaseBusyTimeoutMs ??
        defaultSqliteDatabaseConfig.busyTimeoutMs,
    },
    documentProcessor: {
      ghostscript: binaryConfig(
        defaultGhostscriptConfig,
        parsed.ghostscriptBinary,
        parsed.ghostscriptTimeoutMs,
      ),
      libreoffice: binaryConfig(
        defaultLibreOfficeConfig,
        parsed.libreOfficeBinary,
        parsed.libreOfficeTimeoutMs,
      ),
      pdfcpu: binaryConfig(
        defaultPdfcpuConfig,
        parsed.pdfcpuBinary,
        parsed.pdfcpuTimeoutMs,
      ),
    },
    fetch: {
      defaultProvider: parsed.fetchProvider,
      cacheTtlMs: parsed.fetchCacheTtlMs ?? defaultFetchCacheTtlMs,
      exa: apiProviderConfig(
        defaultExaFetchConfig,
        parsed.exaApiKey,
        parsed.exaTimeoutMs,
      ),
      tavily: apiProviderConfig(
        defaultTavilyFetchConfig,
        parsed.tavilyApiKey,
        parsed.tavilyTimeoutMs,
      ),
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
        ...withDownloadDefaults(defaultAria2cConfig, parsed.aria2cTimeoutMs),
        binary: parsed.aria2cBinary ?? defaultAria2cConfig.binary,
      },
      btch: withDownloadDefaults(defaultBtchConfig, parsed.btchTimeoutMs),
      instaloader: {
        ...withDownloadDefaults(
          defaultInstaloaderConfig,
          parsed.instaloaderTimeoutMs,
        ),
        binary: parsed.instaloaderBinary ?? defaultInstaloaderConfig.binary,
        sessionFile: parsed.instaloaderSessionFile,
        username: parsed.instaloaderUsername,
      },
      tikwm: withDownloadDefaults(defaultTikwmConfig, parsed.tikwmTimeoutMs),
      ytDlp: {
        ...withDownloadDefaults(defaultYtDlpConfig, parsed.ytDlpTimeoutMs),
        binary: parsed.ytDlpBinary ?? defaultYtDlpConfig.binary,
        cookiesFile: parsed.ytDlpCookiesFile,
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
      removebg: apiProviderConfig(
        defaultRemoveBgConfig,
        parsed.removeBgApiKey,
        parsed.removeBgTimeoutMs,
      ),
    },
    news: {
      defaultLanguage: parsed.newsLanguage,
      defaultCountry: parsed.newsCountry,
      defaultProvider: parsed.newsProvider,
      cacheTtlMs: parsed.newsCacheTtlMs ?? defaultNewsCacheTtlMs,
      gnews: apiProviderConfig(
        defaultGNewsConfig,
        parsed.gnewsApiKey,
        parsed.gnewsTimeoutMs,
      ),
      currents: apiProviderConfig(
        defaultCurrentsConfig,
        parsed.currentsApiKey,
        parsed.currentsTimeoutMs,
      ),
      newsdata: apiProviderConfig(
        defaultNewsDataConfig,
        parsed.newsDataApiKey,
        parsed.newsDataTimeoutMs,
      ),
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
      markitdown: binaryConfig(
        defaultMarkItDownConfig,
        parsed.markItDownBinary,
        parsed.markItDownTimeoutMs,
      ),
      paddleocr: {
        ...defaultPaddleOcrConfig,
        accessToken: parsed.baiduAiStudioAccessToken,
      },
    },
    search: {
      defaultProvider: parsed.searchProvider,
      cacheTtlMs: parsed.searchCacheTtlMs ?? defaultSearchCacheTtlMs,
      exa: apiProviderConfig(
        defaultExaConfig,
        parsed.exaApiKey,
        parsed.exaTimeoutMs,
      ),
      serper: apiProviderConfig(
        defaultSerperConfig,
        parsed.serperApiKey,
        parsed.serperTimeoutMs,
      ),
      tavily: apiProviderConfig(
        defaultTavilyConfig,
        parsed.tavilyApiKey,
        parsed.tavilyTimeoutMs,
      ),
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
      openMeteo: apiProviderConfig(
        defaultOpenMeteoConfig,
        parsed.openMeteoApiKey,
        parsed.openMeteoTimeoutMs,
      ),
      weatherApi: apiProviderConfig(
        defaultWeatherApiConfig,
        parsed.weatherApiKey,
        parsed.weatherApiTimeoutMs,
      ),
    },
  };
}

function binaryConfig(
  defaults: { binary: string; timeoutMs: number },
  binary: string | undefined,
  timeoutMs: number | undefined,
): { binary: string; timeoutMs: number } {
  return {
    binary: binary ?? defaults.binary,
    timeoutMs: timeoutMs ?? defaults.timeoutMs,
  };
}

function apiProviderConfig<T extends { timeoutMs: number }>(
  defaults: T,
  apiKey: string | undefined,
  timeoutMs: number | undefined,
) {
  return { ...defaults, apiKey, timeoutMs: timeoutMs ?? defaults.timeoutMs };
}
