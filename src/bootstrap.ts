import { resolve } from "node:path";

import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import { createLazySqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import { openSqliteDatabase } from "@src/shared/database/sqlite.ts";
import { AudioPlayerService } from "@src/services/audio-player/index.ts";
import {
  DocumentProcessorService,
  GhostscriptProvider,
  LibreOfficeProvider,
  PdfcpuProvider,
} from "@src/services/document-processor/index.ts";
import {
  ExaFetchProvider,
  FetchService,
  TavilyFetchProvider,
} from "@src/services/fetch/index.ts";
import { VertexImageProvider } from "@src/services/image/index.ts";
import {
  Aria2cProvider,
  BtchProvider,
  InstaloaderProvider,
  MediaDownloaderService,
  TikwmProvider,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";
import {
  FfmpegProvider,
  LibheifHeicProvider,
  MediaProcessorService,
  RemoveBgProvider,
  RembgProvider,
  SharpProvider,
} from "@src/services/media-processor/index.ts";
import {
  CurrentsProvider,
  GNewsProvider,
  NewsDataProvider,
  NewsService,
} from "@src/services/news/index.ts";
import {
  DiscordWebhookProvider,
  NotifierService,
  TelegramBotProvider,
} from "@src/services/notifier/index.ts";
import {
  LlamaParseProvider,
  MarkItDownProvider,
  PaddleOcrProvider,
  ParserService,
} from "@src/services/parser/index.ts";
import { QrService } from "@src/services/qr/index.ts";
import {
  ExaProvider,
  SearchService,
  SerperProvider,
  TavilyProvider,
} from "@src/services/search/index.ts";
import { ScriptRegistryService } from "@src/services/script-registry/index.ts";
import {
  GroqSpeechToTextProvider,
  NineRouterSpeechToTextProvider,
  SpeechToTextService,
} from "@src/services/speech-to-text/index.ts";
import {
  DeepgramTextToSpeechProvider,
  NineRouterTextToSpeechProvider,
  TextToSpeechService,
} from "@src/services/text-to-speech/index.ts";
import { GoogleWebTranslationProvider } from "@src/services/translation/index.ts";
import { VertexVideoProvider } from "@src/services/video/index.ts";
import {
  OpenMeteoProvider,
  WeatherApiProvider,
  WeatherService,
} from "@src/services/weather/index.ts";
import { SpeakAndPlayWorkflow } from "@src/workflows/speak-and-play.ts";
import { TranscribeWorkflow } from "@src/workflows/transcribe.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  const databasePath = config.database.path.trim();
  const databaseConfig = {
    ...config.database,
    path:
      databasePath && databasePath !== ":memory:"
        ? resolve(databasePath)
        : databasePath,
  };
  const cache = createLazySqliteCache(() => openSqliteDatabase(databaseConfig));
  const audioPlayer = new AudioPlayerService(config.audioPlayer);
  const ghostscript = new GhostscriptProvider(
    config.documentProcessor.ghostscript,
  );
  const libreoffice = new LibreOfficeProvider(
    config.documentProcessor.libreoffice,
  );
  const pdfcpu = new PdfcpuProvider(config.documentProcessor.pdfcpu);
  const documentProcessor = new DocumentProcessorService(
    ghostscript,
    libreoffice,
    pdfcpu,
  );
  const exaFetch = new ExaFetchProvider(config.fetch.exa);
  const tavilyFetch = new TavilyFetchProvider(config.fetch.tavily);
  const image = new VertexImageProvider(config.image.vertex);
  const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
  const btch = new BtchProvider(config.mediaDownloader.btch);
  const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
  const instaloader = new InstaloaderProvider(
    config.mediaDownloader.instaloader,
  );
  const tikwm = new TikwmProvider(config.mediaDownloader.tikwm);
  const ffmpeg = new FfmpegProvider(config.mediaProcessor.ffmpeg);
  const sharp = new SharpProvider();
  const libheif = new LibheifHeicProvider(config.mediaProcessor.libheif);
  const rembg = new RembgProvider();
  const removebg = new RemoveBgProvider(config.mediaProcessor.removebg);
  const mediaProcessor = new MediaProcessorService(
    sharp,
    libheif,
    rembg,
    removebg,
    ffmpeg,
    config.mediaProcessor.defaultBackgroundRemovalProvider,
  );
  const gnews = new GNewsProvider(config.news.gnews);
  const currents = new CurrentsProvider(config.news.currents);
  const newsdata = new NewsDataProvider(config.news.newsdata);
  const discord = new DiscordWebhookProvider(config.notifier.discord);
  const telegram = new TelegramBotProvider(config.notifier.telegram);
  const llamaParse = new LlamaParseProvider(config.parser.llamaparse);
  const markItDown = new MarkItDownProvider(config.parser.markitdown);
  const paddleOcr = new PaddleOcrProvider(config.parser.paddleocr);
  let markItDownAvailable: boolean | undefined;
  const parser = new ParserService(
    llamaParse,
    markItDown,
    paddleOcr,
    {
      llamaparse: Boolean(config.parser.llamaparse.apiKey?.trim()),
      get markitdown() {
        markItDownAvailable ??= markItDown.isAvailable();
        return markItDownAvailable;
      },
      paddleocr: Boolean(config.parser.paddleocr.accessToken?.trim()),
    },
    config.parser.defaultProvider,
  );
  const serper = new SerperProvider(config.search.serper);
  const tavily = new TavilyProvider(config.search.tavily);
  const exa = new ExaProvider(config.search.exa);
  const scriptRegistry = new ScriptRegistryService(config.scriptRegistry);
  const groqSpeechToText = new GroqSpeechToTextProvider(
    config.speechToText.groq,
  );
  const nineRouterSpeechToText = new NineRouterSpeechToTextProvider(
    config.speechToText.nineRouter,
  );
  const deepgramTextToSpeech = new DeepgramTextToSpeechProvider(
    config.textToSpeech.deepgram,
  );
  const nineRouterTextToSpeech = new NineRouterTextToSpeechProvider(
    config.textToSpeech.nineRouter,
  );
  const textToSpeech = new TextToSpeechService(
    deepgramTextToSpeech,
    nineRouterTextToSpeech,
    config.textToSpeech,
    { cache },
  );
  const translation = new GoogleWebTranslationProvider(config.translation);
  const video = new VertexVideoProvider(config.video.vertex);
  const openMeteo = new OpenMeteoProvider(config.weather.openMeteo);
  const weatherApi = new WeatherApiProvider(config.weather.weatherApi);

  const speechToText = new SpeechToTextService(
    groqSpeechToText,
    nineRouterSpeechToText,
    config.speechToText.defaultProvider,
  );

  return {
    close: cache.close,
    audioPlayer,
    documentProcessor,
    fetch: new FetchService(exaFetch, tavilyFetch, {
      defaultProvider: config.fetch.defaultProvider,
      cache,
      cacheTtlMs: config.fetch.cacheTtlMs,
    }),
    image,
    mediaDownloader: new MediaDownloaderService(
      aria2c,
      ytDlp,
      instaloader,
      btch,
      tikwm,
    ),
    mediaProcessor,
    news: new NewsService(gnews, currents, newsdata, {
      defaultProvider: config.news.defaultProvider,
      defaultLanguage: config.news.defaultLanguage,
      defaultCountry: config.news.defaultCountry,
      cache,
      cacheTtlMs: config.news.cacheTtlMs,
    }),
    notifier: new NotifierService(discord, telegram),
    parser,
    qr: new QrService(),
    search: new SearchService(serper, tavily, exa, {
      defaultProvider: config.search.defaultProvider,
      cache,
      cacheTtlMs: config.search.cacheTtlMs,
    }),
    scriptRegistry,
    speechToText,
    textToSpeech,
    translation,
    video,
    weather: new WeatherService(openMeteo, weatherApi, {
      defaultProvider: config.weather.defaultProvider,
      defaultLocation: config.weather.defaultLocation,
      cache,
      cacheTtlMs: config.weather.cacheTtlMs,
    }),
    workflows: {
      speakAndPlay: new SpeakAndPlayWorkflow(textToSpeech, audioPlayer),
      transcribe: new TranscribeWorkflow(mediaProcessor, speechToText),
    },
  };
}

export type Blip = ReturnType<typeof createBlip>;
