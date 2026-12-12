import {
  fetchProviders,
  type FetchProvider,
} from "@src/services/fetch/index.ts";
import {
  normalizeBifrostBaseUrl,
  validateVertexImageModel,
  type VertexImageModel,
} from "@src/services/image/index.ts";
import {
  backgroundRemovalProviders,
  type BackgroundRemovalProvider,
} from "@src/services/media-processor/index.ts";
import { newsProviders, type NewsProvider } from "@src/services/news/index.ts";
import {
  parserProviders,
  type ParserProvider,
} from "@src/services/parser/index.ts";
import {
  searchProviders,
  type SearchProvider,
} from "@src/services/search/index.ts";
import {
  groqSpeechToTextModels,
  normalizeNineRouterBaseUrl,
  speechToTextProviders,
  validateNineRouterSpeechToTextModel,
  type GroqSpeechToTextModel,
  type SpeechToTextProvider,
} from "@src/services/speech-to-text/index.ts";
import {
  textToSpeechProviders,
  validateDeepgramTextToSpeechModel,
  validateNineRouterTextToSpeechModel,
  type DeepgramTextToSpeechModel,
  type NineRouterTextToSpeechModel,
  type TextToSpeechProvider,
} from "@src/services/text-to-speech/index.ts";
import {
  validateVertexVideoModel,
  type VertexVideoModel,
} from "@src/services/video/index.ts";
import {
  weatherProviders,
  type WeatherProvider,
} from "@src/services/weather/index.ts";

export type Environment = Record<string, string | undefined>;

export type ParsedEnvironment = {
  aria2cBinary?: string;
  btchTimeoutMs?: number;
  audioPlayerBinary?: string;
  audioPlayerTimeoutMs?: number;
  aria2cTimeoutMs?: number;
  bifrostApiKey?: string;
  bifrostBaseUrl?: string;
  backgroundRemovalProvider?: BackgroundRemovalProvider;
  currentsApiKey?: string;
  currentsTimeoutMs?: number;
  databaseBusyTimeoutMs?: number;
  databasePath?: string;
  deepgramApiKey?: string;
  deepgramTtsModel?: DeepgramTextToSpeechModel;
  deepgramTtsTimeoutMs?: number;
  discordTimeoutMs?: number;
  discordWebhookUrl?: string;
  downloadDir?: string;
  exaApiKey?: string;
  exaTimeoutMs?: number;
  fetchProvider?: FetchProvider;
  fetchCacheTtlMs?: number;
  ffmpegBinary?: string;
  ffmpegTimeoutMs?: number;
  ffprobeBinary?: string;
  ghostscriptBinary?: string;
  ghostscriptTimeoutMs?: number;
  instaloaderBinary?: string;
  instaloaderSessionFile?: string;
  instaloaderTimeoutMs?: number;
  instaloaderUsername?: string;
  libheifDecoderBinary?: string;
  libheifEncoderBinary?: string;
  libheifTimeoutMs?: number;
  libreOfficeBinary?: string;
  libreOfficeTimeoutMs?: number;
  baiduAiStudioAccessToken?: string;
  llamaCloudApiKey?: string;
  markItDownBinary?: string;
  markItDownTimeoutMs?: number;
  googleTranslateTimeoutMs?: number;
  imageOutputDir?: string;
  groqApiKey?: string;
  groqSttModel?: GroqSpeechToTextModel;
  groqSttTimeoutMs?: number;
  nineRouterApiKey?: string;
  nineRouterBaseUrl?: string;
  nineRouterSttModel?: string;
  nineRouterSttTimeoutMs?: number;
  nineRouterTtsModel?: NineRouterTextToSpeechModel;
  nineRouterTtsTimeoutMs?: number;
  newsLanguage?: string;
  newsCountry?: string;
  newsProvider?: NewsProvider;
  newsCacheTtlMs?: number;
  newsDataApiKey?: string;
  newsDataTimeoutMs?: number;
  parserProvider?: ParserProvider;
  pdfcpuBinary?: string;
  pdfcpuTimeoutMs?: number;
  removeBgApiKey?: string;
  removeBgTimeoutMs?: number;
  gnewsApiKey?: string;
  gnewsTimeoutMs?: number;
  searchProvider?: SearchProvider;
  searchCacheTtlMs?: number;
  speechToTextProvider?: SpeechToTextProvider;
  serperApiKey?: string;
  serperTimeoutMs?: number;
  scriptDir?: string;
  tavilyApiKey?: string;
  tavilyTimeoutMs?: number;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramTimeoutMs?: number;
  tikwmTimeoutMs?: number;
  textToSpeechOutputDir?: string;
  textToSpeechProvider?: TextToSpeechProvider;
  textToSpeechModelCacheTtlMs?: number;
  vertexImageModel?: VertexImageModel;
  vertexImageTimeoutMs?: number;
  vertexVideoModel?: VertexVideoModel;
  vertexVideoTimeoutMs?: number;
  videoOutputDir?: string;
  ytDlpBinary?: string;
  ytDlpCookiesFile?: string;
  ytDlpTimeoutMs?: number;
  weatherLocation?: string;
  weatherProvider?: WeatherProvider;
  weatherCacheTtlMs?: number;
  openMeteoApiKey?: string;
  openMeteoTimeoutMs?: number;
  weatherApiKey?: string;
  weatherApiTimeoutMs?: number;
};

export function readEnvironment(
  environment: Environment = Bun.env,
): ParsedEnvironment {
  function readString(name: string): string | undefined {
    return environment[name]?.trim() || undefined;
  }

  function readPositiveInteger(name: string): number | undefined {
    const value = readString(name);
    if (value === undefined) {
      return undefined;
    }

    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`${name} must be a positive integer`);
    }

    return parsed;
  }

  function readNonNegativeInteger(name: string): number | undefined {
    const value = readString(name);
    if (value === undefined) {
      return undefined;
    }

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new Error(`${name} must be a non-negative integer`);
    }

    return parsed;
  }

  function readNewsCode(name: string): string | undefined {
    const value = readString(name)?.toLowerCase();
    if (value !== undefined && !/^[a-z]{2}$/.test(value)) {
      throw new Error(`${name} must be a two-letter code`);
    }

    return value;
  }

  function readChoice<T extends string>(
    name: string,
    choices: readonly T[],
  ): T | undefined {
    const value = readString(name);
    if (value === undefined) {
      return undefined;
    }

    const choice = choices.find((choice) => choice === value);
    if (choice === undefined) {
      throw new Error(`${name} must be one of: ${choices.join(", ")}`);
    }

    return choice;
  }

  function readValidated<T>(
    name: string,
    validate: (value: string) => T,
    errorMessage?: string,
  ): T | undefined {
    const value = readString(name);
    if (value === undefined) {
      return undefined;
    }

    try {
      return validate(value);
    } catch (error) {
      if (errorMessage === undefined) {
        throw error;
      }

      throw new Error(`${name} ${errorMessage}`);
    }
  }

  return {
    aria2cBinary: readString("BLIP_ARIA2C_BINARY"),
    aria2cTimeoutMs: readPositiveInteger("BLIP_ARIA2C_TIMEOUT_MS"),
    btchTimeoutMs: readPositiveInteger("BLIP_BTCH_TIMEOUT_MS"),

    audioPlayerBinary: readString("BLIP_AUDIO_PLAYER_BINARY"),
    audioPlayerTimeoutMs: readPositiveInteger("BLIP_AUDIO_PLAYER_TIMEOUT_MS"),

    bifrostApiKey: readString("BLIP_BIFROST_API_KEY"),
    bifrostBaseUrl: readValidated(
      "BLIP_BIFROST_BASE_URL",
      normalizeBifrostBaseUrl,
    ),

    backgroundRemovalProvider: readChoice(
      "BLIP_BACKGROUND_REMOVAL_PROVIDER",
      backgroundRemovalProviders,
    ),

    currentsApiKey: readString("BLIP_CURRENTS_API_KEY"),
    currentsTimeoutMs: readPositiveInteger("BLIP_CURRENTS_TIMEOUT_MS"),

    databaseBusyTimeoutMs: readNonNegativeInteger(
      "BLIP_DATABASE_BUSY_TIMEOUT_MS",
    ),
    databasePath: readString("BLIP_DATABASE_PATH"),

    deepgramApiKey: readString("BLIP_DEEPGRAM_API_KEY"),
    deepgramTtsModel: readValidated(
      "BLIP_DEEPGRAM_TTS_MODEL",
      validateDeepgramTextToSpeechModel,
      "must be an Aura or Flux text-to-speech model ID",
    ),
    deepgramTtsTimeoutMs: readPositiveInteger("BLIP_DEEPGRAM_TTS_TIMEOUT_MS"),

    discordTimeoutMs: readPositiveInteger("BLIP_DISCORD_TIMEOUT_MS"),
    discordWebhookUrl: readString("BLIP_DISCORD_WEBHOOK_URL"),

    downloadDir: readString("BLIP_DOWNLOAD_DIR"),

    exaApiKey: readString("BLIP_EXA_API_KEY"),
    exaTimeoutMs: readPositiveInteger("BLIP_EXA_TIMEOUT_MS"),

    fetchProvider: readChoice("BLIP_FETCH_PROVIDER", fetchProviders),
    fetchCacheTtlMs: readPositiveInteger("BLIP_FETCH_CACHE_TTL_MS"),

    ffmpegBinary: readString("BLIP_FFMPEG_BINARY"),
    ffmpegTimeoutMs: readPositiveInteger("BLIP_FFMPEG_TIMEOUT_MS"),
    ffprobeBinary: readString("BLIP_FFPROBE_BINARY"),

    ghostscriptBinary: readString("BLIP_GHOSTSCRIPT_BINARY"),
    ghostscriptTimeoutMs: readPositiveInteger("BLIP_GHOSTSCRIPT_TIMEOUT_MS"),

    instaloaderBinary: readString("BLIP_INSTALOADER_BINARY"),
    instaloaderSessionFile: readString("BLIP_INSTALOADER_SESSION_FILE"),
    instaloaderTimeoutMs: readPositiveInteger("BLIP_INSTALOADER_TIMEOUT_MS"),
    instaloaderUsername: readString("BLIP_INSTALOADER_USERNAME"),

    libheifDecoderBinary: readString("BLIP_LIBHEIF_DECODER_BINARY"),
    libheifEncoderBinary: readString("BLIP_LIBHEIF_ENCODER_BINARY"),
    libheifTimeoutMs: readPositiveInteger("BLIP_LIBHEIF_TIMEOUT_MS"),

    libreOfficeBinary: readString("BLIP_LIBREOFFICE_BINARY"),
    libreOfficeTimeoutMs: readPositiveInteger("BLIP_LIBREOFFICE_TIMEOUT_MS"),

    baiduAiStudioAccessToken: readString("BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN"),
    llamaCloudApiKey: readString("BLIP_LLAMA_CLOUD_API_KEY"),
    markItDownBinary: readString("BLIP_MARKITDOWN_BINARY"),
    markItDownTimeoutMs: readPositiveInteger("BLIP_MARKITDOWN_TIMEOUT_MS"),

    googleTranslateTimeoutMs: readPositiveInteger(
      "BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS",
    ),
    imageOutputDir: readString("BLIP_IMAGE_OUTPUT_DIR"),

    groqApiKey: readString("BLIP_GROQ_API_KEY"),
    groqSttModel: readChoice("BLIP_GROQ_STT_MODEL", groqSpeechToTextModels),
    groqSttTimeoutMs: readPositiveInteger("BLIP_GROQ_STT_TIMEOUT_MS"),

    nineRouterApiKey: readString("BLIP_9ROUTER_API_KEY"),
    nineRouterBaseUrl: readValidated(
      "BLIP_9ROUTER_BASE_URL",
      normalizeNineRouterBaseUrl,
      "must be an HTTP or HTTPS API root without credentials, query parameters, a fragment, or an audio operation path",
    ),
    nineRouterSttModel: readValidated(
      "BLIP_9ROUTER_STT_MODEL",
      validateNineRouterSpeechToTextModel,
      "must be a non-empty model ID without whitespace or control characters and at most 200 characters",
    ),
    nineRouterSttTimeoutMs: readPositiveInteger("BLIP_9ROUTER_STT_TIMEOUT_MS"),
    nineRouterTtsModel: readValidated(
      "BLIP_9ROUTER_TTS_MODEL",
      validateNineRouterTextToSpeechModel,
      "must use edge-tts/<voice-id>, google-tts/<language-code>, or inworld/<model-id>/<voice-id>",
    ),
    nineRouterTtsTimeoutMs: readPositiveInteger("BLIP_9ROUTER_TTS_TIMEOUT_MS"),

    newsLanguage: readNewsCode("BLIP_NEWS_LANGUAGE"),
    newsCountry: readNewsCode("BLIP_NEWS_COUNTRY"),
    newsProvider: readChoice("BLIP_NEWS_PROVIDER", newsProviders),
    newsCacheTtlMs: readPositiveInteger("BLIP_NEWS_CACHE_TTL_MS"),
    newsDataApiKey: readString("BLIP_NEWSDATA_API_KEY"),
    newsDataTimeoutMs: readPositiveInteger("BLIP_NEWSDATA_TIMEOUT_MS"),

    parserProvider: readChoice("BLIP_PARSER_PROVIDER", parserProviders),

    pdfcpuBinary: readString("BLIP_PDFCPU_BINARY"),
    pdfcpuTimeoutMs: readPositiveInteger("BLIP_PDFCPU_TIMEOUT_MS"),

    removeBgApiKey: readString("BLIP_REMOVEBG_API_KEY"),
    removeBgTimeoutMs: readPositiveInteger("BLIP_REMOVEBG_TIMEOUT_MS"),

    gnewsApiKey: readString("BLIP_GNEWS_API_KEY"),
    gnewsTimeoutMs: readPositiveInteger("BLIP_GNEWS_TIMEOUT_MS"),

    searchProvider: readChoice("BLIP_SEARCH_PROVIDER", searchProviders),
    searchCacheTtlMs: readPositiveInteger("BLIP_SEARCH_CACHE_TTL_MS"),

    speechToTextProvider: readChoice(
      "BLIP_STT_PROVIDER",
      speechToTextProviders,
    ),
    serperApiKey: readString("BLIP_SERPER_API_KEY"),
    serperTimeoutMs: readPositiveInteger("BLIP_SERPER_TIMEOUT_MS"),

    scriptDir: readString("BLIP_SCRIPT_DIR"),
    tavilyApiKey: readString("BLIP_TAVILY_API_KEY"),
    tavilyTimeoutMs: readPositiveInteger("BLIP_TAVILY_TIMEOUT_MS"),

    telegramBotToken: readString("BLIP_TELEGRAM_BOT_TOKEN"),
    telegramChatId: readString("BLIP_TELEGRAM_CHAT_ID"),
    telegramTimeoutMs: readPositiveInteger("BLIP_TELEGRAM_TIMEOUT_MS"),

    tikwmTimeoutMs: readPositiveInteger("BLIP_TIKWM_TIMEOUT_MS"),

    textToSpeechOutputDir: readString("BLIP_TTS_OUTPUT_DIR"),
    textToSpeechProvider: readChoice(
      "BLIP_TTS_PROVIDER",
      textToSpeechProviders,
    ),
    textToSpeechModelCacheTtlMs: readPositiveInteger(
      "BLIP_TTS_MODEL_CACHE_TTL_MS",
    ),

    vertexImageModel: readValidated(
      "BLIP_VERTEX_IMAGE_MODEL",
      validateVertexImageModel,
    ),
    vertexImageTimeoutMs: readPositiveInteger("BLIP_VERTEX_IMAGE_TIMEOUT_MS"),

    vertexVideoModel: readValidated(
      "BLIP_VERTEX_VIDEO_MODEL",
      validateVertexVideoModel,
    ),
    vertexVideoTimeoutMs: readPositiveInteger("BLIP_VERTEX_VIDEO_TIMEOUT_MS"),
    videoOutputDir: readString("BLIP_VIDEO_OUTPUT_DIR"),

    weatherLocation: readString("BLIP_WEATHER_LOCATION"),
    weatherProvider: readChoice("BLIP_WEATHER_PROVIDER", weatherProviders),
    weatherCacheTtlMs: readPositiveInteger("BLIP_WEATHER_CACHE_TTL_MS"),
    openMeteoApiKey: readString("BLIP_OPEN_METEO_API_KEY"),
    openMeteoTimeoutMs: readPositiveInteger("BLIP_OPEN_METEO_TIMEOUT_MS"),
    weatherApiKey: readString("BLIP_WEATHERAPI_API_KEY"),
    weatherApiTimeoutMs: readPositiveInteger("BLIP_WEATHERAPI_TIMEOUT_MS"),

    ytDlpBinary: readString("BLIP_YTDLP_BINARY"),
    ytDlpCookiesFile: readString("BLIP_YTDLP_COOKIES_FILE"),
    ytDlpTimeoutMs: readPositiveInteger("BLIP_YTDLP_TIMEOUT_MS"),
  };
}
