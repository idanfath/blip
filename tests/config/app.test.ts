import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

import { createAppConfig, readEnvironment } from "@src/config/index.ts";

describe("readEnvironment", () => {
  test("treats blanks as absent and preserves integer parsing rules", () => {
    const parsed = readEnvironment({
      BLIP_FETCH_PROVIDER: " ",
      BLIP_NEWS_COUNTRY: " ID ",
      BLIP_ARIA2C_TIMEOUT_MS: " 1e3 ",
      BLIP_BTCH_TIMEOUT_MS: "9007199254740992",
      BLIP_DATABASE_BUSY_TIMEOUT_MS: " 0 ",
    });

    expect(parsed).toMatchObject({
      fetchProvider: undefined,
      newsCountry: "id",
      aria2cTimeoutMs: 1000,
      btchTimeoutMs: 9007199254740992,
      databaseBusyTimeoutMs: 0,
    });
    expect(() =>
      readEnvironment({ BLIP_DATABASE_BUSY_TIMEOUT_MS: "9007199254740992" }),
    ).toThrow("BLIP_DATABASE_BUSY_TIMEOUT_MS must be a non-negative integer");
  });

  test("reports the first validation error in parser order", () => {
    expect(() =>
      readEnvironment({
        BLIP_FETCH_PROVIDER: "other",
        BLIP_ARIA2C_TIMEOUT_MS: "0",
      }),
    ).toThrow("BLIP_ARIA2C_TIMEOUT_MS must be a positive integer");
  });
});

describe("createAppConfig", () => {
  test("uses cwd output defaults and an XDG database path", () => {
    const config = createAppConfig({ XDG_DATA_HOME: "/tmp/blip-data" });

    expect(config.image.outputDir).toBe(".");
    expect(config.mediaDownloader.aria2c.downloadDir).toBe(".");
    expect(config.mediaDownloader.btch.downloadDir).toBe(".");
    expect(config.mediaDownloader.instaloader.downloadDir).toBe(".");
    expect(config.mediaDownloader.tikwm.downloadDir).toBe(".");
    expect(config.mediaDownloader.ytDlp.downloadDir).toBe(".");
    expect(config.mediaProcessor.ffmpeg).toEqual({
      binary: "ffmpeg",
      probeBinary: "ffprobe",
      timeoutMs: 1800000,
    });
    expect(config.textToSpeech.outputDir).toBe(".");
    expect(config.database.path).toBe(
      resolve("/tmp/blip-data/blip/blip.sqlite"),
    );
    expect(config.scriptRegistry.rootDir).toBe(
      resolve("/tmp/blip-data/blip/scripts"),
    );
  });

  test("loads database configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_DATABASE_PATH: " storage/custom.sqlite ",
      BLIP_DATABASE_BUSY_TIMEOUT_MS: "0",
    });

    expect(config.database).toEqual({
      path: "storage/custom.sqlite",
      busyTimeoutMs: 0,
    });
  });

  test("loads script registry storage from the environment", () => {
    const config = createAppConfig({
      XDG_DATA_HOME: "/tmp/blip-data",
      BLIP_SCRIPT_DIR: " storage/scripts ",
    });

    expect(config.scriptRegistry).toEqual({
      rootDir: resolve("storage/scripts"),
      runtimeCommands: {
        bun: "bun",
        python3: "python3",
        bash: "bash",
      },
    });
  });

  test("uses the supplied home for database and scripts when XDG data is relative", () => {
    const config = createAppConfig({
      HOME: "/home/tester",
      XDG_DATA_HOME: "relative-data",
    });

    expect(config.database.path).toBe(
      "/home/tester/.local/share/blip/blip.sqlite",
    );
    expect(config.scriptRegistry.rootDir).toBe(
      "/home/tester/.local/share/blip/scripts",
    );
  });

  test("rejects a negative database busy timeout", () => {
    expect(() =>
      createAppConfig({ BLIP_DATABASE_BUSY_TIMEOUT_MS: "-1" }),
    ).toThrow("BLIP_DATABASE_BUSY_TIMEOUT_MS must be a non-negative integer");
  });

  test("loads BTCH timeout configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_BTCH_TIMEOUT_MS: "45000",
    });

    expect(config.mediaDownloader.btch).toMatchObject({
      baseUrl: "https://backend1.tioo.eu.org",
      timeoutMs: 45000,
    });
  });

  test("applies the shared download directory and provider-specific timeouts", () => {
    const defaults = createAppConfig({}).mediaDownloader;
    const { mediaDownloader } = createAppConfig({
      BLIP_DOWNLOAD_DIR: " storage/downloads ",
      BLIP_BTCH_TIMEOUT_MS: "45000",
      BLIP_YTDLP_TIMEOUT_MS: " ",
    });

    expect(mediaDownloader).toEqual({
      aria2c: { ...defaults.aria2c, downloadDir: "storage/downloads" },
      btch: {
        ...defaults.btch,
        downloadDir: "storage/downloads",
        timeoutMs: 45000,
      },
      instaloader: {
        ...defaults.instaloader,
        downloadDir: "storage/downloads",
      },
      tikwm: { ...defaults.tikwm, downloadDir: "storage/downloads" },
      ytDlp: { ...defaults.ytDlp, downloadDir: "storage/downloads" },
    });
  });

  test("loads TikWM downloader configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_TIKWM_TIMEOUT_MS: "45000",
      BLIP_DOWNLOAD_DIR: " storage/tiktok ",
    });

    expect(config.mediaDownloader.tikwm).toEqual({
      baseUrl: "https://www.tikwm.com",
      downloadDir: "storage/tiktok",
      timeoutMs: 45000,
    });
  });

  test("rejects invalid TikWM timeout configuration", () => {
    expect(() => createAppConfig({ BLIP_TIKWM_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_TIKWM_TIMEOUT_MS must be a positive integer",
    );
  });

  test("loads the yt-dlp cookies file from the environment", () => {
    const config = createAppConfig({
      BLIP_YTDLP_COOKIES_FILE: " storage/private/session.txt ",
    });

    expect(config.mediaDownloader.ytDlp.cookiesFile).toBe(
      "storage/private/session.txt",
    );
  });

  test("loads Instaloader session configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_INSTALOADER_BINARY: " python-instaloader ",
      BLIP_INSTALOADER_USERNAME: " person ",
      BLIP_INSTALOADER_SESSION_FILE: " storage/private/instagram.session ",
      BLIP_INSTALOADER_TIMEOUT_MS: "45000",
    });

    expect(config.mediaDownloader.instaloader).toMatchObject({
      binary: "python-instaloader",
      username: "person",
      sessionFile: "storage/private/instagram.session",
      timeoutMs: 45000,
    });
  });

  test("loads Discord webhook configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_DISCORD_WEBHOOK_URL: " https://discord.com/api/webhooks/id/token ",
      BLIP_DISCORD_TIMEOUT_MS: "5000",
    });

    expect(config.notifier.discord).toEqual({
      webhookUrl: "https://discord.com/api/webhooks/id/token",
      timeoutMs: 5000,
    });
  });

  test("loads Telegram bot configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_TELEGRAM_BOT_TOKEN: " test-credential ",
      BLIP_TELEGRAM_CHAT_ID: " 456 ",
      BLIP_TELEGRAM_TIMEOUT_MS: "7000",
    });

    expect(config.notifier.telegram).toEqual({
      botToken: "test-credential",
      chatId: "456",
      timeoutMs: 7000,
    });
  });

  test("loads image generation configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_BIFROST_API_KEY: " bifrost-secret ",
      BLIP_BIFROST_BASE_URL: " https://example.com/v1/ ",
      BLIP_IMAGE_OUTPUT_DIR: " storage/generated-images ",
      BLIP_VERTEX_IMAGE_MODEL: " vertex/gemini-3-pro-image ",
      BLIP_VERTEX_IMAGE_TIMEOUT_MS: "45000",
    });

    expect(config.image).toEqual({
      outputDir: "storage/generated-images",
      vertex: {
        apiKey: "bifrost-secret",
        baseUrl: "https://example.com/v1",
        defaultModel: "vertex/gemini-3-pro-image",
        timeoutMs: 45000,
      },
    });
  });

  test("loads video generation configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_BIFROST_API_KEY: " bifrost-secret ",
      BLIP_BIFROST_BASE_URL: " https://example.com/v1/ ",
      BLIP_VIDEO_OUTPUT_DIR: " storage/generated-videos ",
      BLIP_VERTEX_VIDEO_MODEL: " vertex/veo-3.1 ",
      BLIP_VERTEX_VIDEO_TIMEOUT_MS: "420000",
    });

    expect(config.video).toEqual({
      outputDir: "storage/generated-videos",
      vertex: {
        apiKey: "bifrost-secret",
        baseUrl: "https://example.com/v1",
        defaultModel: "vertex/veo-3.1",
        timeoutMs: 420000,
      },
    });
  });

  test("loads background removal provider configuration", () => {
    const config = createAppConfig({
      BLIP_BACKGROUND_REMOVAL_PROVIDER: " removebg ",
      BLIP_REMOVEBG_API_KEY: " removebg-secret ",
      BLIP_REMOVEBG_TIMEOUT_MS: "45000",
    });

    expect(config.mediaProcessor).toEqual({
      defaultBackgroundRemovalProvider: "removebg",
      ffmpeg: {
        binary: "ffmpeg",
        probeBinary: "ffprobe",
        timeoutMs: 1800000,
      },
      libheif: {
        decoderBinary: "heif-dec",
        encoderBinary: "heif-enc",
        timeoutMs: 120000,
      },
      removebg: {
        apiKey: "removebg-secret",
        endpoint: "https://api.remove.bg/v1.0/removebg",
        timeoutMs: 45000,
      },
    });
  });

  test("loads FFmpeg configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_FFMPEG_BINARY: " custom-ffmpeg ",
      BLIP_FFPROBE_BINARY: " custom-ffprobe ",
      BLIP_FFMPEG_TIMEOUT_MS: "45000",
    });

    expect(config.mediaProcessor.ffmpeg).toEqual({
      binary: "custom-ffmpeg",
      probeBinary: "custom-ffprobe",
      timeoutMs: 45000,
    });
  });

  test("rejects invalid FFmpeg timeout configuration", () => {
    expect(() => createAppConfig({ BLIP_FFMPEG_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_FFMPEG_TIMEOUT_MS must be a positive integer",
    );
  });

  test("loads document processor configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_GHOSTSCRIPT_BINARY: " custom-gs ",
      BLIP_GHOSTSCRIPT_TIMEOUT_MS: "45000",
      BLIP_LIBREOFFICE_BINARY: " custom-libreoffice ",
      BLIP_LIBREOFFICE_TIMEOUT_MS: "47000",
      BLIP_PDFCPU_BINARY: " custom-pdfcpu ",
      BLIP_PDFCPU_TIMEOUT_MS: "46000",
    });

    expect(config.documentProcessor).toEqual({
      ghostscript: { binary: "custom-gs", timeoutMs: 45000 },
      libreoffice: { binary: "custom-libreoffice", timeoutMs: 47000 },
      pdfcpu: { binary: "custom-pdfcpu", timeoutMs: 46000 },
    });
  });

  test("rejects invalid document processor timeout configuration", () => {
    expect(() => createAppConfig({ BLIP_GHOSTSCRIPT_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_GHOSTSCRIPT_TIMEOUT_MS must be a positive integer",
    );
    expect(() => createAppConfig({ BLIP_LIBREOFFICE_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_LIBREOFFICE_TIMEOUT_MS must be a positive integer",
    );
    expect(() => createAppConfig({ BLIP_PDFCPU_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_PDFCPU_TIMEOUT_MS must be a positive integer",
    );
  });

  test("loads libheif configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_LIBHEIF_DECODER_BINARY: " custom-heif-dec ",
      BLIP_LIBHEIF_ENCODER_BINARY: " custom-heif-enc ",
      BLIP_LIBHEIF_TIMEOUT_MS: "45000",
    });

    expect(config.mediaProcessor.libheif).toEqual({
      decoderBinary: "custom-heif-dec",
      encoderBinary: "custom-heif-enc",
      timeoutMs: 45000,
    });
  });

  test("loads parser configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_PARSER_PROVIDER: " llamaparse ",
      BLIP_LLAMA_CLOUD_API_KEY: " llama-secret ",
      BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN: " baidu-secret ",
      BLIP_MARKITDOWN_BINARY: " md-local ",
      BLIP_MARKITDOWN_TIMEOUT_MS: "60000",
    });

    expect(config.parser).toMatchObject({
      defaultProvider: "llamaparse",
      llamaparse: {
        apiKey: "llama-secret",
        baseUrl: "https://api.cloud.llamaindex.ai",
        defaultTier: "agentic",
        defaultVersion: "latest",
      },
      paddleocr: {
        accessToken: "baidu-secret",
        baseUrl: "https://paddleocr.aistudio-app.com",
        requestTimeoutMs: 60000,
        jobTimeoutMs: 1800000,
        pollIntervalMs: 5000,
      },
      markitdown: { binary: "md-local", timeoutMs: 60000 },
    });
  });

  test("rejects an unknown default parser provider", () => {
    expect(() => createAppConfig({ BLIP_PARSER_PROVIDER: "other" })).toThrow(
      "BLIP_PARSER_PROVIDER must be one of: llamaparse, markitdown, paddleocr",
    );
  });

  test("loads search provider configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_SEARCH_PROVIDER: " exa ",
      BLIP_SEARCH_CACHE_TTL_MS: "120000",
      BLIP_EXA_API_KEY: " exa-secret ",
      BLIP_EXA_TIMEOUT_MS: "7000",
      BLIP_SERPER_API_KEY: " serper-secret ",
      BLIP_SERPER_TIMEOUT_MS: "8000",
      BLIP_TAVILY_API_KEY: " tavily-secret ",
      BLIP_TAVILY_TIMEOUT_MS: "9000",
    });

    expect(config.search).toEqual({
      defaultProvider: "exa",
      cacheTtlMs: 120000,
      exa: {
        apiKey: "exa-secret",
        timeoutMs: 7000,
      },
      serper: {
        apiKey: "serper-secret",
        timeoutMs: 8000,
      },
      tavily: {
        apiKey: "tavily-secret",
        timeoutMs: 9000,
      },
    });
  });

  test("loads fetch provider configuration from shared provider environments", () => {
    const config = createAppConfig({
      BLIP_FETCH_PROVIDER: " tavily ",
      BLIP_FETCH_CACHE_TTL_MS: "1800000",
      BLIP_EXA_API_KEY: " exa-secret ",
      BLIP_EXA_TIMEOUT_MS: "7000",
      BLIP_TAVILY_API_KEY: " tavily-secret ",
      BLIP_TAVILY_TIMEOUT_MS: "9000",
    });

    expect(config.fetch).toEqual({
      defaultProvider: "tavily",
      cacheTtlMs: 1800000,
      exa: {
        apiKey: "exa-secret",
        timeoutMs: 7000,
      },
      tavily: {
        apiKey: "tavily-secret",
        timeoutMs: 9000,
      },
    });
  });

  test("loads translation configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_GOOGLE_TRANSLATE_TIMEOUT_MS: "10000",
    });

    expect(config.translation).toEqual({ timeoutMs: 10000 });
  });

  test("loads news provider configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_NEWS_PROVIDER: " currents ",
      BLIP_NEWS_LANGUAGE: " ID ",
      BLIP_NEWS_COUNTRY: " id ",
      BLIP_NEWS_CACHE_TTL_MS: "180000",
      BLIP_GNEWS_API_KEY: " g ",
      BLIP_GNEWS_TIMEOUT_MS: "11000",
      BLIP_CURRENTS_API_KEY: " c ",
      BLIP_CURRENTS_TIMEOUT_MS: "12000",
      BLIP_NEWSDATA_API_KEY: " n ",
      BLIP_NEWSDATA_TIMEOUT_MS: "13000",
    });

    expect(config.news).toEqual({
      defaultLanguage: "id",
      defaultCountry: "id",
      defaultProvider: "currents",
      cacheTtlMs: 180000,
      gnews: {
        apiKey: "g",
        timeoutMs: 11000,
      },
      currents: {
        apiKey: "c",
        timeoutMs: 12000,
      },
      newsdata: {
        apiKey: "n",
        timeoutMs: 13000,
      },
    });
  });

  test("loads audio player and text-to-speech configuration", () => {
    const config = createAppConfig({
      BLIP_AUDIO_PLAYER_BINARY: " custom-ffplay ",
      BLIP_AUDIO_PLAYER_TIMEOUT_MS: "45000",
      BLIP_DEEPGRAM_API_KEY: " d ",
      BLIP_DEEPGRAM_TTS_MODEL: " flux-haley-en ",
      BLIP_DEEPGRAM_TTS_TIMEOUT_MS: "18000",
      BLIP_9ROUTER_API_KEY: " r ",
      BLIP_9ROUTER_BASE_URL: " https://router.example/v1/ ",
      BLIP_9ROUTER_TTS_MODEL: " google-tts/id ",
      BLIP_9ROUTER_TTS_TIMEOUT_MS: "19000",
      BLIP_TTS_OUTPUT_DIR: " storage/speech ",
      BLIP_TTS_PROVIDER: " 9router ",
      BLIP_TTS_MODEL_CACHE_TTL_MS: "7200000",
    });

    expect(config.audioPlayer).toEqual({
      binary: "custom-ffplay",
      timeoutMs: 45000,
    });
    expect(config.textToSpeech).toEqual({
      outputDir: "storage/speech",
      defaultFormat: "mp3",
      defaultProvider: "9router",
      modelCatalogCacheTtlMs: 7200000,
      deepgram: {
        apiKey: "d",
        defaultModel: "flux-haley-en",
        timeoutMs: 18000,
      },
      nineRouter: {
        apiKey: "r",
        baseUrl: "https://router.example/v1",
        defaultModel: "google-tts/id",
        timeoutMs: 19000,
      },
    });
  });

  test("loads speech-to-text configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_STT_PROVIDER: " 9router ",
      BLIP_GROQ_API_KEY: " g ",
      BLIP_GROQ_STT_MODEL: " whisper-large-v3 ",
      BLIP_GROQ_STT_TIMEOUT_MS: "16000",
      BLIP_9ROUTER_API_KEY: " r ",
      BLIP_9ROUTER_BASE_URL: " https://router.example/v1/ ",
      BLIP_9ROUTER_STT_MODEL: " groq/whisper-large-v3 ",
      BLIP_9ROUTER_STT_TIMEOUT_MS: "17000",
    });

    expect(config.speechToText).toEqual({
      defaultProvider: "9router",
      groq: {
        apiKey: "g",
        defaultModel: "whisper-large-v3",
        timeoutMs: 16000,
      },
      nineRouter: {
        apiKey: "r",
        baseUrl: "https://router.example/v1",
        defaultModel: "groq/whisper-large-v3",
        timeoutMs: 17000,
      },
    });
  });

  test("loads weather provider configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_WEATHER_PROVIDER: " weatherapi ",
      BLIP_WEATHER_LOCATION: " Makassar, Indonesia ",
      BLIP_WEATHER_CACHE_TTL_MS: "600000",
      BLIP_OPEN_METEO_API_KEY: " open-key ",
      BLIP_OPEN_METEO_TIMEOUT_MS: "14000",
      BLIP_WEATHERAPI_API_KEY: " weather-key ",
      BLIP_WEATHERAPI_TIMEOUT_MS: "15000",
    });

    expect(config.weather).toEqual({
      defaultLocation: "Makassar, Indonesia",
      defaultProvider: "weatherapi",
      cacheTtlMs: 600000,
      openMeteo: {
        apiKey: "open-key",
        timeoutMs: 14000,
      },
      weatherApi: {
        apiKey: "weather-key",
        timeoutMs: 15000,
      },
    });
  });

  test("rejects an unknown default weather provider", () => {
    expect(() => createAppConfig({ BLIP_WEATHER_PROVIDER: "other" })).toThrow(
      "BLIP_WEATHER_PROVIDER must be one of: open-meteo, weatherapi",
    );
  });

  test("rejects invalid weather cache configuration", () => {
    expect(() => createAppConfig({ BLIP_WEATHER_CACHE_TTL_MS: "0" })).toThrow(
      "BLIP_WEATHER_CACHE_TTL_MS must be a positive integer",
    );
  });

  test("rejects an unknown default news provider", () => {
    expect(() => createAppConfig({ BLIP_NEWS_PROVIDER: "other" })).toThrow(
      "BLIP_NEWS_PROVIDER must be one of: gnews, currents, newsdata",
    );
  });

  test("rejects invalid default news language and country codes", () => {
    expect(() => createAppConfig({ BLIP_NEWS_LANGUAGE: "english" })).toThrow(
      "BLIP_NEWS_LANGUAGE must be a two-letter code",
    );
    expect(() => createAppConfig({ BLIP_NEWS_COUNTRY: "1d" })).toThrow(
      "BLIP_NEWS_COUNTRY must be a two-letter code",
    );
  });

  test("rejects invalid speech-to-text provider and configuration", () => {
    expect(() => createAppConfig({ BLIP_STT_PROVIDER: "other" })).toThrow(
      "BLIP_STT_PROVIDER must be one of: groq, 9router",
    );
    expect(() => createAppConfig({ BLIP_GROQ_STT_MODEL: "other" })).toThrow(
      "BLIP_GROQ_STT_MODEL must be one of: whisper-large-v3-turbo, whisper-large-v3",
    );
    expect(() =>
      createAppConfig({ BLIP_9ROUTER_STT_MODEL: "other/model" }),
    ).toThrow("BLIP_9ROUTER_STT_MODEL must be a non-empty model ID");
    expect(() =>
      createAppConfig({
        BLIP_9ROUTER_BASE_URL: "https://router.example/v1/audio/transcriptions",
      }),
    ).toThrow("BLIP_9ROUTER_BASE_URL must be an HTTP or HTTPS API root");
    expect(() =>
      createAppConfig({ BLIP_9ROUTER_BASE_URL: "http://router.example/v1" }),
    ).toThrow("BLIP_9ROUTER_BASE_URL must be an HTTP or HTTPS API root");
  });

  test("rejects invalid text-to-speech configuration", () => {
    expect(() =>
      createAppConfig({ BLIP_DEEPGRAM_TTS_MODEL: "nova-3" }),
    ).toThrow("BLIP_DEEPGRAM_TTS_MODEL must be an Aura or Flux");
    expect(() =>
      createAppConfig({ BLIP_9ROUTER_TTS_MODEL: "nvidia/fastpitch/voice" }),
    ).toThrow("BLIP_9ROUTER_TTS_MODEL must use");
    expect(() => createAppConfig({ BLIP_TTS_PROVIDER: "other" })).toThrow(
      "BLIP_TTS_PROVIDER must be one of: deepgram, 9router",
    );
    expect(() => createAppConfig({ BLIP_TTS_MODEL_CACHE_TTL_MS: "0" })).toThrow(
      "BLIP_TTS_MODEL_CACHE_TTL_MS must be a positive integer",
    );
    expect(() =>
      createAppConfig({ BLIP_AUDIO_PLAYER_TIMEOUT_MS: "0" }),
    ).toThrow("BLIP_AUDIO_PLAYER_TIMEOUT_MS must be a positive integer");
  });

  test("rejects invalid image generation configuration", () => {
    expect(() =>
      createAppConfig({ BLIP_BIFROST_BASE_URL: "file:///tmp/bifrost" }),
    ).toThrow("Bifrost base URL must use HTTP or HTTPS");
    expect(() =>
      createAppConfig({ BLIP_VERTEX_IMAGE_MODEL: "vertex/unknown" }),
    ).toThrow("Vertex image model must be one of");
  });

  test("rejects invalid video generation configuration", () => {
    expect(() =>
      createAppConfig({ BLIP_VERTEX_VIDEO_MODEL: "vertex/veo-unknown" }),
    ).toThrow("Vertex video model must be one of");
    expect(() =>
      createAppConfig({ BLIP_VERTEX_VIDEO_TIMEOUT_MS: "0" }),
    ).toThrow("BLIP_VERTEX_VIDEO_TIMEOUT_MS must be a positive integer");
  });

  test("rejects invalid news cache configuration", () => {
    expect(() => createAppConfig({ BLIP_NEWS_CACHE_TTL_MS: "0" })).toThrow(
      "BLIP_NEWS_CACHE_TTL_MS must be a positive integer",
    );
  });

  test("rejects invalid search configuration", () => {
    expect(() => createAppConfig({ BLIP_SEARCH_PROVIDER: "other" })).toThrow(
      "BLIP_SEARCH_PROVIDER must be one of: serper, tavily, exa",
    );
    expect(() => createAppConfig({ BLIP_SEARCH_CACHE_TTL_MS: "0" })).toThrow(
      "BLIP_SEARCH_CACHE_TTL_MS must be a positive integer",
    );
  });

  test("rejects invalid fetch configuration", () => {
    expect(() => createAppConfig({ BLIP_FETCH_PROVIDER: "other" })).toThrow(
      "BLIP_FETCH_PROVIDER must be one of: exa, tavily",
    );
    expect(() => createAppConfig({ BLIP_FETCH_CACHE_TTL_MS: "0" })).toThrow(
      "BLIP_FETCH_CACHE_TTL_MS must be a positive integer",
    );
  });

  test("rejects invalid background removal configuration", () => {
    expect(() =>
      createAppConfig({ BLIP_BACKGROUND_REMOVAL_PROVIDER: "other" }),
    ).toThrow(
      "BLIP_BACKGROUND_REMOVAL_PROVIDER must be one of: rembg, removebg",
    );
    expect(() => createAppConfig({ BLIP_REMOVEBG_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_REMOVEBG_TIMEOUT_MS must be a positive integer",
    );
    expect(() => createAppConfig({ BLIP_LIBHEIF_TIMEOUT_MS: "0" })).toThrow(
      "BLIP_LIBHEIF_TIMEOUT_MS must be a positive integer",
    );
  });
});
