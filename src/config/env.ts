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
  paddleOcrModels,
  parserProviders,
  type PaddleOcrModel,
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
  baiduAiStudioAccessToken?: string;
  paddleOcrJobTimeoutMs?: number;
  paddleOcrModel?: PaddleOcrModel;
  paddleOcrPollIntervalMs?: number;
  paddleOcrRequestTimeoutMs?: number;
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
  tavilyApiKey?: string;
  tavilyTimeoutMs?: number;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramTimeoutMs?: number;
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
  return {
    aria2cBinary: readOptionalString(environment.BLIP_ARIA2C_BINARY),
    aria2cTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_ARIA2C_TIMEOUT_MS,
      "BLIP_ARIA2C_TIMEOUT_MS",
    ),
    btchTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_BTCH_TIMEOUT_MS,
      "BLIP_BTCH_TIMEOUT_MS",
    ),
    audioPlayerBinary: readOptionalString(environment.BLIP_AUDIO_PLAYER_BINARY),
    audioPlayerTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_AUDIO_PLAYER_TIMEOUT_MS,
      "BLIP_AUDIO_PLAYER_TIMEOUT_MS",
    ),
    bifrostApiKey: readOptionalString(environment.BLIP_BIFROST_API_KEY),
    bifrostBaseUrl: readOptionalBifrostBaseUrl(
      environment.BLIP_BIFROST_BASE_URL,
    ),
    backgroundRemovalProvider: readOptionalBackgroundRemovalProvider(
      environment.BLIP_BACKGROUND_REMOVAL_PROVIDER,
    ),
    currentsApiKey: readOptionalString(environment.BLIP_CURRENTS_API_KEY),
    currentsTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_CURRENTS_TIMEOUT_MS,
      "BLIP_CURRENTS_TIMEOUT_MS",
    ),
    databaseBusyTimeoutMs: readOptionalNonNegativeInteger(
      environment.BLIP_DATABASE_BUSY_TIMEOUT_MS,
      "BLIP_DATABASE_BUSY_TIMEOUT_MS",
    ),
    databasePath: readOptionalString(environment.BLIP_DATABASE_PATH),
    deepgramApiKey: readOptionalString(environment.BLIP_DEEPGRAM_API_KEY),
    deepgramTtsModel: readOptionalDeepgramTextToSpeechModel(
      environment.BLIP_DEEPGRAM_TTS_MODEL,
    ),
    deepgramTtsTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_DEEPGRAM_TTS_TIMEOUT_MS,
      "BLIP_DEEPGRAM_TTS_TIMEOUT_MS",
    ),
    discordTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_DISCORD_TIMEOUT_MS,
      "BLIP_DISCORD_TIMEOUT_MS",
    ),
    discordWebhookUrl: readOptionalString(environment.BLIP_DISCORD_WEBHOOK_URL),
    downloadDir: readOptionalString(environment.BLIP_DOWNLOAD_DIR),
    exaApiKey: readOptionalString(environment.BLIP_EXA_API_KEY),
    exaTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_EXA_TIMEOUT_MS,
      "BLIP_EXA_TIMEOUT_MS",
    ),
    fetchProvider: readOptionalFetchProvider(environment.BLIP_FETCH_PROVIDER),
    fetchCacheTtlMs: readOptionalPositiveInteger(
      environment.BLIP_FETCH_CACHE_TTL_MS,
      "BLIP_FETCH_CACHE_TTL_MS",
    ),
    ffmpegBinary: readOptionalString(environment.BLIP_FFMPEG_BINARY),
    ffmpegTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_FFMPEG_TIMEOUT_MS,
      "BLIP_FFMPEG_TIMEOUT_MS",
    ),
    ffprobeBinary: readOptionalString(environment.BLIP_FFPROBE_BINARY),
    ghostscriptBinary: readOptionalString(environment.BLIP_GHOSTSCRIPT_BINARY),
    ghostscriptTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_GHOSTSCRIPT_TIMEOUT_MS,
      "BLIP_GHOSTSCRIPT_TIMEOUT_MS",
    ),
    instaloaderBinary: readOptionalString(environment.BLIP_INSTALOADER_BINARY),
    instaloaderSessionFile: readOptionalString(
      environment.BLIP_INSTALOADER_SESSION_FILE,
    ),
    instaloaderTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_INSTALOADER_TIMEOUT_MS,
      "BLIP_INSTALOADER_TIMEOUT_MS",
    ),
    instaloaderUsername: readOptionalString(
      environment.BLIP_INSTALOADER_USERNAME,
    ),
    libheifDecoderBinary: readOptionalString(
      environment.BLIP_LIBHEIF_DECODER_BINARY,
    ),
    libheifEncoderBinary: readOptionalString(
      environment.BLIP_LIBHEIF_ENCODER_BINARY,
    ),
    libheifTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_LIBHEIF_TIMEOUT_MS,
      "BLIP_LIBHEIF_TIMEOUT_MS",
    ),
    llamaCloudApiKey: readOptionalString(environment.BLIP_LLAMA_CLOUD_API_KEY),
    markItDownBinary: readOptionalString(environment.BLIP_MARKITDOWN_BINARY),
    markItDownTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_MARKITDOWN_TIMEOUT_MS,
      "BLIP_MARKITDOWN_TIMEOUT_MS",
    ),
    googleTranslateTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS,
      "BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS",
    ),
    imageOutputDir: readOptionalString(environment.BLIP_IMAGE_OUTPUT_DIR),
    groqApiKey: readOptionalString(environment.BLIP_GROQ_API_KEY),
    groqSttModel: readOptionalGroqSpeechToTextModel(
      environment.BLIP_GROQ_STT_MODEL,
    ),
    groqSttTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_GROQ_STT_TIMEOUT_MS,
      "BLIP_GROQ_STT_TIMEOUT_MS",
    ),
    nineRouterApiKey: readOptionalString(environment.BLIP_9ROUTER_API_KEY),
    nineRouterBaseUrl: readOptionalNineRouterBaseUrl(
      environment.BLIP_9ROUTER_BASE_URL,
    ),
    nineRouterSttModel: readOptionalNineRouterSpeechToTextModel(
      environment.BLIP_9ROUTER_STT_MODEL,
    ),
    nineRouterSttTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_9ROUTER_STT_TIMEOUT_MS,
      "BLIP_9ROUTER_STT_TIMEOUT_MS",
    ),
    nineRouterTtsModel: readOptionalNineRouterTextToSpeechModel(
      environment.BLIP_9ROUTER_TTS_MODEL,
    ),
    nineRouterTtsTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_9ROUTER_TTS_TIMEOUT_MS,
      "BLIP_9ROUTER_TTS_TIMEOUT_MS",
    ),
    newsLanguage: readOptionalNewsCode(
      environment.BLIP_NEWS_LANGUAGE,
      "BLIP_NEWS_LANGUAGE",
    ),
    newsCountry: readOptionalNewsCode(
      environment.BLIP_NEWS_COUNTRY,
      "BLIP_NEWS_COUNTRY",
    ),
    newsProvider: readOptionalNewsProvider(environment.BLIP_NEWS_PROVIDER),
    newsCacheTtlMs: readOptionalPositiveInteger(
      environment.BLIP_NEWS_CACHE_TTL_MS,
      "BLIP_NEWS_CACHE_TTL_MS",
    ),
    newsDataApiKey: readOptionalString(environment.BLIP_NEWSDATA_API_KEY),
    newsDataTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_NEWSDATA_TIMEOUT_MS,
      "BLIP_NEWSDATA_TIMEOUT_MS",
    ),
    parserProvider: readOptionalParserProvider(
      environment.BLIP_PARSER_PROVIDER,
    ),
    baiduAiStudioAccessToken: readOptionalString(
      environment.BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN,
    ),
    paddleOcrJobTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_PADDLEOCR_JOB_TIMEOUT_MS,
      "BLIP_PADDLEOCR_JOB_TIMEOUT_MS",
    ),
    paddleOcrModel: readOptionalPaddleOcrModel(
      environment.BLIP_PADDLEOCR_MODEL,
    ),
    paddleOcrPollIntervalMs: readOptionalPositiveInteger(
      environment.BLIP_PADDLEOCR_POLL_INTERVAL_MS,
      "BLIP_PADDLEOCR_POLL_INTERVAL_MS",
    ),
    paddleOcrRequestTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_PADDLEOCR_REQUEST_TIMEOUT_MS,
      "BLIP_PADDLEOCR_REQUEST_TIMEOUT_MS",
    ),
    pdfcpuBinary: readOptionalString(environment.BLIP_PDFCPU_BINARY),
    pdfcpuTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_PDFCPU_TIMEOUT_MS,
      "BLIP_PDFCPU_TIMEOUT_MS",
    ),
    removeBgApiKey: readOptionalString(environment.BLIP_REMOVEBG_API_KEY),
    removeBgTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_REMOVEBG_TIMEOUT_MS,
      "BLIP_REMOVEBG_TIMEOUT_MS",
    ),
    gnewsApiKey: readOptionalString(environment.BLIP_GNEWS_API_KEY),
    gnewsTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_GNEWS_TIMEOUT_MS,
      "BLIP_GNEWS_TIMEOUT_MS",
    ),
    searchProvider: readOptionalSearchProvider(
      environment.BLIP_SEARCH_PROVIDER,
    ),
    searchCacheTtlMs: readOptionalPositiveInteger(
      environment.BLIP_SEARCH_CACHE_TTL_MS,
      "BLIP_SEARCH_CACHE_TTL_MS",
    ),
    speechToTextProvider: readOptionalSpeechToTextProvider(
      environment.BLIP_STT_PROVIDER,
    ),
    serperApiKey: readOptionalString(environment.BLIP_SERPER_API_KEY),
    serperTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_SERPER_TIMEOUT_MS,
      "BLIP_SERPER_TIMEOUT_MS",
    ),
    tavilyApiKey: readOptionalString(environment.BLIP_TAVILY_API_KEY),
    tavilyTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_TAVILY_TIMEOUT_MS,
      "BLIP_TAVILY_TIMEOUT_MS",
    ),
    telegramBotToken: readOptionalString(environment.BLIP_TELEGRAM_BOT_TOKEN),
    telegramChatId: readOptionalString(environment.BLIP_TELEGRAM_CHAT_ID),
    telegramTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_TELEGRAM_TIMEOUT_MS,
      "BLIP_TELEGRAM_TIMEOUT_MS",
    ),
    textToSpeechOutputDir: readOptionalString(environment.BLIP_TTS_OUTPUT_DIR),
    textToSpeechProvider: readOptionalTextToSpeechProvider(
      environment.BLIP_TTS_PROVIDER,
    ),
    textToSpeechModelCacheTtlMs: readOptionalPositiveInteger(
      environment.BLIP_TTS_MODEL_CACHE_TTL_MS,
      "BLIP_TTS_MODEL_CACHE_TTL_MS",
    ),
    vertexImageModel: readOptionalVertexImageModel(
      environment.BLIP_VERTEX_IMAGE_MODEL,
    ),
    vertexImageTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_VERTEX_IMAGE_TIMEOUT_MS,
      "BLIP_VERTEX_IMAGE_TIMEOUT_MS",
    ),
    vertexVideoModel: readOptionalVertexVideoModel(
      environment.BLIP_VERTEX_VIDEO_MODEL,
    ),
    vertexVideoTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_VERTEX_VIDEO_TIMEOUT_MS,
      "BLIP_VERTEX_VIDEO_TIMEOUT_MS",
    ),
    videoOutputDir: readOptionalString(environment.BLIP_VIDEO_OUTPUT_DIR),
    weatherLocation: readOptionalString(environment.BLIP_WEATHER_LOCATION),
    weatherProvider: readOptionalWeatherProvider(
      environment.BLIP_WEATHER_PROVIDER,
    ),
    weatherCacheTtlMs: readOptionalPositiveInteger(
      environment.BLIP_WEATHER_CACHE_TTL_MS,
      "BLIP_WEATHER_CACHE_TTL_MS",
    ),
    openMeteoApiKey: readOptionalString(environment.BLIP_OPEN_METEO_API_KEY),
    openMeteoTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_OPEN_METEO_TIMEOUT_MS,
      "BLIP_OPEN_METEO_TIMEOUT_MS",
    ),
    weatherApiKey: readOptionalString(environment.BLIP_WEATHERAPI_API_KEY),
    weatherApiTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_WEATHERAPI_TIMEOUT_MS,
      "BLIP_WEATHERAPI_TIMEOUT_MS",
    ),
    ytDlpBinary: readOptionalString(environment.BLIP_YTDLP_BINARY),
    ytDlpCookiesFile: readOptionalString(environment.BLIP_YTDLP_COOKIES_FILE),
    ytDlpTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_YTDLP_TIMEOUT_MS,
      "BLIP_YTDLP_TIMEOUT_MS",
    ),
  };
}

function readOptionalString(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

function readOptionalBifrostBaseUrl(
  value: string | undefined,
): string | undefined {
  const normalized = readOptionalString(value);
  return normalized === undefined
    ? undefined
    : normalizeBifrostBaseUrl(normalized);
}

function readOptionalVertexImageModel(
  value: string | undefined,
): VertexImageModel | undefined {
  const normalized = readOptionalString(value);
  return normalized === undefined
    ? undefined
    : validateVertexImageModel(normalized);
}

function readOptionalVertexVideoModel(
  value: string | undefined,
): VertexVideoModel | undefined {
  const normalized = readOptionalString(value);
  return normalized === undefined
    ? undefined
    : validateVertexVideoModel(normalized);
}

function readOptionalNewsCode(
  value: string | undefined,
  name: string,
): string | undefined {
  const normalized = readOptionalString(value)?.toLowerCase();

  if (normalized === undefined) {
    return undefined;
  }

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new Error(`${name} must be a two-letter code`);
  }

  return normalized;
}

function readOptionalNewsProvider(
  value: string | undefined,
): NewsProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(newsProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_NEWS_PROVIDER must be one of: ${newsProviders.join(", ")}`,
    );
  }

  return normalized as NewsProvider;
}

function readOptionalFetchProvider(
  value: string | undefined,
): FetchProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(fetchProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_FETCH_PROVIDER must be one of: ${fetchProviders.join(", ")}`,
    );
  }

  return normalized as FetchProvider;
}

function readOptionalParserProvider(
  value: string | undefined,
): ParserProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(parserProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_PARSER_PROVIDER must be one of: ${parserProviders.join(", ")}`,
    );
  }

  return normalized as ParserProvider;
}

function readOptionalPaddleOcrModel(
  value: string | undefined,
): PaddleOcrModel | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(paddleOcrModels as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_PADDLEOCR_MODEL must be one of: ${paddleOcrModels.join(", ")}`,
    );
  }

  return normalized as PaddleOcrModel;
}

function readOptionalSearchProvider(
  value: string | undefined,
): SearchProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(searchProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_SEARCH_PROVIDER must be one of: ${searchProviders.join(", ")}`,
    );
  }

  return normalized as SearchProvider;
}

function readOptionalBackgroundRemovalProvider(
  value: string | undefined,
): BackgroundRemovalProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(backgroundRemovalProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_BACKGROUND_REMOVAL_PROVIDER must be one of: ${backgroundRemovalProviders.join(", ")}`,
    );
  }

  return normalized as BackgroundRemovalProvider;
}

function readOptionalSpeechToTextProvider(
  value: string | undefined,
): SpeechToTextProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(speechToTextProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_STT_PROVIDER must be one of: ${speechToTextProviders.join(", ")}`,
    );
  }

  return normalized as SpeechToTextProvider;
}

function readOptionalGroqSpeechToTextModel(
  value: string | undefined,
): GroqSpeechToTextModel | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(groqSpeechToTextModels as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_GROQ_STT_MODEL must be one of: ${groqSpeechToTextModels.join(", ")}`,
    );
  }

  return normalized as GroqSpeechToTextModel;
}

function readOptionalNineRouterBaseUrl(
  value: string | undefined,
): string | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  try {
    return normalizeNineRouterBaseUrl(normalized);
  } catch {
    throw new Error(
      "BLIP_9ROUTER_BASE_URL must be an HTTP or HTTPS API root without credentials, query parameters, a fragment, or an audio operation path",
    );
  }
}

function readOptionalNineRouterSpeechToTextModel(
  value: string | undefined,
): string | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  try {
    return validateNineRouterSpeechToTextModel(normalized);
  } catch {
    throw new Error(
      "BLIP_9ROUTER_STT_MODEL must be a non-empty model ID without whitespace or control characters and at most 200 characters",
    );
  }
}

function readOptionalNineRouterTextToSpeechModel(
  value: string | undefined,
): NineRouterTextToSpeechModel | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  try {
    return validateNineRouterTextToSpeechModel(normalized);
  } catch {
    throw new Error(
      "BLIP_9ROUTER_TTS_MODEL must use edge-tts/<voice-id>, google-tts/<language-code>, or inworld/<model-id>/<voice-id>",
    );
  }
}

function readOptionalTextToSpeechProvider(
  value: string | undefined,
): TextToSpeechProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(textToSpeechProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_TTS_PROVIDER must be one of: ${textToSpeechProviders.join(", ")}`,
    );
  }

  return normalized as TextToSpeechProvider;
}

function readOptionalDeepgramTextToSpeechModel(
  value: string | undefined,
): DeepgramTextToSpeechModel | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  try {
    return validateDeepgramTextToSpeechModel(normalized);
  } catch {
    throw new Error(
      "BLIP_DEEPGRAM_TTS_MODEL must be an Aura or Flux text-to-speech model ID",
    );
  }
}

function readOptionalWeatherProvider(
  value: string | undefined,
): WeatherProvider | undefined {
  const normalized = readOptionalString(value);

  if (normalized === undefined) {
    return undefined;
  }

  if (!(weatherProviders as readonly string[]).includes(normalized)) {
    throw new Error(
      `BLIP_WEATHER_PROVIDER must be one of: ${weatherProviders.join(", ")}`,
    );
  }

  return normalized as WeatherProvider;
}

function readOptionalNonNegativeInteger(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }

  return parsed;
}

function readOptionalPositiveInteger(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}
