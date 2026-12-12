import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import type { AudioPlayerDiagnostic } from "@src/services/audio-player/index.ts";
import type { DocumentToolDiagnostic } from "@src/services/document-processor/index.ts";
import type {
  Aria2cDiagnostic,
  InstaloaderDiagnostic,
  YtDlpDiagnostic,
} from "@src/services/media-downloader/index.ts";
import type {
  FfmpegDiagnostic,
  LibheifDiagnostic,
  RembgDiagnostic,
} from "@src/services/media-processor/index.ts";
import type { MarkItDownDiagnostic } from "@src/services/parser/index.ts";

export type CredentialDiagnostic = {
  name:
    | "image"
    | "video"
    | "background-removal"
    | "fetch"
    | "parser"
    | "search"
    | "news"
    | "speech-to-text"
    | "text-to-speech"
    | "weather"
    | "discord"
    | "telegram";
  status: "ok" | "warning" | "failed";
  details: string[];
  message?: string;
};

export async function runDoctor(): Promise<number> {
  const config = createAppConfig();
  const blip = createBlip(config);
  const [
    aria2c,
    ytDlp,
    instaloader,
    audioPlayer,
    ghostscript,
    libreoffice,
    pdfcpu,
    rembg,
    libheif,
    ffmpeg,
    markitdown,
  ] = await Promise.all([
    blip.mediaDownloader.aria2c.diagnose(),
    blip.mediaDownloader.ytDlp.diagnose(),
    blip.mediaDownloader.instaloader.diagnose(),
    blip.audioPlayer.diagnose(),
    blip.documentProcessor.ghostscript.diagnose(),
    blip.documentProcessor.libreoffice.diagnose(),
    blip.documentProcessor.pdfcpu.diagnose(),
    blip.mediaProcessor.rembg.diagnose(),
    blip.mediaProcessor.libheif.diagnose(),
    blip.mediaProcessor.ffmpeg.diagnose(),
    blip.parser.markitdown.diagnose(),
  ]);
  const dependencyDiagnostics = [aria2c, ytDlp, instaloader];
  const credentialDiagnostics = diagnoseCredentials(
    config,
    Boolean(markitdown.resolvedPath),
  );

  for (const diagnostic of dependencyDiagnostics) {
    printDependencyDiagnostic(diagnostic);
  }

  printDependencyDiagnostic(audioPlayer, true);
  printDependencyDiagnostic(ghostscript, true);
  printDependencyDiagnostic(libreoffice, true);
  printDependencyDiagnostic(pdfcpu, true);
  printDependencyDiagnostic(rembg, true);
  for (const diagnostic of libheif) {
    printDependencyDiagnostic(diagnostic, true);
  }
  for (const diagnostic of ffmpeg) {
    printDependencyDiagnostic(diagnostic, true);
  }
  printDependencyDiagnostic(
    markitdown,
    config.parser.defaultProvider !== "markitdown",
  );

  for (const diagnostic of credentialDiagnostics) {
    printCredentialDiagnostic(diagnostic);
  }

  return dependencyDiagnostics.every((diagnostic) => diagnostic.ok) &&
    (config.parser.defaultProvider !== "markitdown" || markitdown.ok) &&
    credentialDiagnostics.every((diagnostic) => diagnostic.status !== "failed")
    ? 0
    : 1;
}

export function diagnoseCredentials(
  config: AppConfig,
  markItDownAvailable = false,
): CredentialDiagnostic[] {
  return [
    diagnoseImageCredentials(config),
    diagnoseVideoCredentials(config),
    diagnoseBackgroundRemovalCredentials(config),
    diagnoseFetchCredentials(config),
    diagnoseParserCredentials(config, markItDownAvailable),
    diagnoseSearchCredentials(config),
    diagnoseNewsCredentials(config),
    diagnoseSpeechToTextCredentials(config),
    diagnoseTextToSpeechCredentials(config),
    diagnoseWeatherCredentials(config),
    diagnoseDiscordCredentials(config),
    diagnoseTelegramCredentials(config),
  ];
}

function diagnoseBackgroundRemovalCredentials(
  config: AppConfig,
): CredentialDiagnostic {
  const defaultProvider =
    config.mediaProcessor.defaultBackgroundRemovalProvider;
  const removeBgConfigured = Boolean(
    config.mediaProcessor.removebg.apiKey?.trim(),
  );
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `remove.bg key: ${formatConfigured(removeBgConfigured)}`,
  ];

  if (defaultProvider === "removebg" && !removeBgConfigured) {
    return {
      name: "background-removal",
      status: "failed",
      details,
      message: "default remove.bg provider is missing its API key",
    };
  }

  if (!removeBgConfigured) {
    return {
      name: "background-removal",
      status: "warning",
      details,
      message: "remove.bg API is not configured",
    };
  }

  return { name: "background-removal", status: "ok", details };
}

function diagnoseImageCredentials(config: AppConfig): CredentialDiagnostic {
  const configured = Boolean(config.image.vertex.apiKey?.trim());
  const details = [
    `Bifrost key: ${formatConfigured(configured)}`,
    "Bifrost base URL: configured",
    `default model: ${config.image.vertex.defaultModel}`,
    "output directory: configured",
  ];

  if (!configured) {
    return {
      name: "image",
      status: "warning",
      details,
      message: "Bifrost image generation is not configured",
    };
  }

  return { name: "image", status: "ok", details };
}

function diagnoseVideoCredentials(config: AppConfig): CredentialDiagnostic {
  const configured = Boolean(config.video.vertex.apiKey?.trim());
  const details = [
    `Bifrost key: ${formatConfigured(configured)}`,
    "Bifrost base URL: configured",
    `default model: ${config.video.vertex.defaultModel}`,
    "output directory: configured",
  ];

  if (!configured) {
    return {
      name: "video",
      status: "warning",
      details,
      message: "Bifrost video generation is not configured",
    };
  }

  return { name: "video", status: "ok", details };
}

function diagnoseFetchCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.fetch.defaultProvider;
  const exaConfigured = Boolean(config.fetch.exa.apiKey?.trim());
  const tavilyConfigured = Boolean(config.fetch.tavily.apiKey?.trim());
  const configuredProviders = [exaConfigured, tavilyConfigured].filter(
    Boolean,
  ).length;
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Exa key: ${formatConfigured(exaConfigured)}`,
    `Tavily key: ${formatConfigured(tavilyConfigured)}`,
  ];

  if (
    (defaultProvider === "exa" && !exaConfigured) ||
    (defaultProvider === "tavily" && !tavilyConfigured)
  ) {
    return {
      name: "fetch",
      status: "failed",
      details,
      message: `default fetch provider is missing its key: ${defaultProvider}`,
    };
  }

  if (configuredProviders === 0) {
    return {
      name: "fetch",
      status: "warning",
      details,
      message: "no fetch providers are configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "fetch",
      status: "warning",
      details,
      message:
        "multiple fetch providers are configured; set BLIP_FETCH_PROVIDER or use --provider",
    };
  }

  return { name: "fetch", status: "ok", details };
}

function diagnoseParserCredentials(
  config: AppConfig,
  markItDownAvailable: boolean,
): CredentialDiagnostic {
  const defaultProvider = config.parser.defaultProvider;
  const llamaParseConfigured = Boolean(config.parser.llamaparse.apiKey?.trim());
  const paddleOcrConfigured = Boolean(
    config.parser.paddleocr.accessToken?.trim(),
  );
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `LlamaParse: ${formatConfigured(llamaParseConfigured)}`,
    `PaddleOCR: ${formatConfigured(paddleOcrConfigured)}`,
    "MarkItDown: see executable diagnostic",
  ];

  if (
    (defaultProvider === "llamaparse" && !llamaParseConfigured) ||
    (defaultProvider === "paddleocr" && !paddleOcrConfigured)
  ) {
    return {
      name: "parser",
      status: "failed",
      details,
      message: `default parser provider is missing its key: ${defaultProvider}`,
    };
  }

  if (defaultProvider === "markitdown" && !markItDownAvailable) {
    return {
      name: "parser",
      status: "failed",
      details,
      message: "default parser provider is missing its executable: markitdown",
    };
  }

  const configuredProviders = [
    markItDownAvailable,
    llamaParseConfigured,
    paddleOcrConfigured,
  ].filter(Boolean).length;

  if (configuredProviders === 0) {
    return {
      name: "parser",
      status: "warning",
      details,
      message: "no parser providers are configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "parser",
      status: "warning",
      details,
      message:
        "multiple parser providers are configured; set BLIP_PARSER_PROVIDER or use --provider",
    };
  }

  return { name: "parser", status: "ok", details };
}

function diagnoseSearchCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.search.defaultProvider;
  const serperConfigured = Boolean(config.search.serper.apiKey?.trim());
  const tavilyConfigured = Boolean(config.search.tavily.apiKey?.trim());
  const exaConfigured = Boolean(config.search.exa.apiKey?.trim());
  const configuredProviders = [
    serperConfigured,
    tavilyConfigured,
    exaConfigured,
  ].filter(Boolean).length;
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Serper key: ${formatConfigured(serperConfigured)}`,
    `Tavily key: ${formatConfigured(tavilyConfigured)}`,
    `Exa key: ${formatConfigured(exaConfigured)}`,
  ];

  if (
    (defaultProvider === "serper" && !serperConfigured) ||
    (defaultProvider === "tavily" && !tavilyConfigured) ||
    (defaultProvider === "exa" && !exaConfigured)
  ) {
    return {
      name: "search",
      status: "failed",
      details,
      message: `default search provider is missing its key: ${defaultProvider}`,
    };
  }

  if (configuredProviders === 0) {
    return {
      name: "search",
      status: "warning",
      details,
      message: "no search provider keys are configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "search",
      status: "warning",
      details,
      message:
        "multiple search providers are configured; set BLIP_SEARCH_PROVIDER or use --provider",
    };
  }

  return { name: "search", status: "ok", details };
}

function diagnoseNewsCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.news.defaultProvider;
  const gnewsConfigured = Boolean(config.news.gnews.apiKey?.trim());
  const currentsConfigured = Boolean(config.news.currents.apiKey?.trim());
  const newsDataConfigured = Boolean(config.news.newsdata.apiKey?.trim());
  const configuredProviders = [
    gnewsConfigured,
    currentsConfigured,
    newsDataConfigured,
  ].filter(Boolean).length;
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `GNews key: ${formatConfigured(gnewsConfigured)}`,
    `Currents key: ${formatConfigured(currentsConfigured)}`,
    `NewsData key: ${formatConfigured(newsDataConfigured)}`,
  ];

  if (
    (defaultProvider === "gnews" && !gnewsConfigured) ||
    (defaultProvider === "currents" && !currentsConfigured) ||
    (defaultProvider === "newsdata" && !newsDataConfigured)
  ) {
    return {
      name: "news",
      status: "failed",
      details,
      message: `default news provider is missing its key: ${defaultProvider}`,
    };
  }

  if (configuredProviders === 0) {
    return {
      name: "news",
      status: "warning",
      details,
      message: "no news providers are configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "news",
      status: "warning",
      details,
      message:
        "multiple news providers are configured; set BLIP_NEWS_PROVIDER or use --provider",
    };
  }

  return { name: "news", status: "ok", details };
}

function diagnoseSpeechToTextCredentials(
  config: AppConfig,
): CredentialDiagnostic {
  const defaultProvider = config.speechToText.defaultProvider;
  const groqConfigured = Boolean(config.speechToText.groq.apiKey?.trim());
  const nineRouterKeyConfigured = Boolean(
    config.speechToText.nineRouter.apiKey?.trim(),
  );
  const nineRouterModelConfigured = Boolean(
    config.speechToText.nineRouter.defaultModel?.trim(),
  );
  const nineRouterConfigured =
    nineRouterKeyConfigured && nineRouterModelConfigured;
  const configuredProviders = [groqConfigured, nineRouterConfigured].filter(
    Boolean,
  ).length;
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Groq key: ${formatConfigured(groqConfigured)}`,
    `Groq default model: ${config.speechToText.groq.defaultModel}`,
    `9Router key: ${formatConfigured(nineRouterKeyConfigured)}`,
    "9Router base URL: configured",
    `9Router default model: ${config.speechToText.nineRouter.defaultModel ?? "not set"}`,
  ];

  if (defaultProvider === "groq" && !groqConfigured) {
    return {
      name: "speech-to-text",
      status: "failed",
      details,
      message: "default speech-to-text provider is missing its key: groq",
    };
  }

  if (defaultProvider === "9router" && !nineRouterKeyConfigured) {
    return {
      name: "speech-to-text",
      status: "failed",
      details,
      message: "default speech-to-text provider is missing its key: 9router",
    };
  }

  if (defaultProvider === "9router" && !nineRouterModelConfigured) {
    return {
      name: "speech-to-text",
      status: "failed",
      details,
      message: "default speech-to-text provider is missing its model: 9router",
    };
  }

  if (!nineRouterKeyConfigured && nineRouterModelConfigured) {
    return {
      name: "speech-to-text",
      status: "failed",
      details,
      message: "9router default speech-to-text model requires its API key",
    };
  }

  if (configuredProviders === 0 && nineRouterKeyConfigured) {
    return {
      name: "speech-to-text",
      status: "warning",
      details,
      message:
        "9router has no default speech-to-text model; select it with an explicit model",
    };
  }

  if (configuredProviders === 0) {
    return {
      name: "speech-to-text",
      status: "warning",
      details,
      message: "no speech-to-text provider is configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "speech-to-text",
      status: "warning",
      details,
      message:
        "multiple speech-to-text providers are configured; set BLIP_STT_PROVIDER or use --provider",
    };
  }

  return { name: "speech-to-text", status: "ok", details };
}

function diagnoseTextToSpeechCredentials(
  config: AppConfig,
): CredentialDiagnostic {
  const defaultProvider = config.textToSpeech.defaultProvider;
  const deepgramConfigured = Boolean(
    config.textToSpeech.deepgram.apiKey?.trim(),
  );
  const nineRouterKeyConfigured = Boolean(
    config.textToSpeech.nineRouter.apiKey?.trim(),
  );
  const nineRouterModelConfigured = Boolean(
    config.textToSpeech.nineRouter.defaultModel?.trim(),
  );
  const nineRouterConfigured =
    nineRouterKeyConfigured && nineRouterModelConfigured;
  const configuredProviders = [deepgramConfigured, nineRouterConfigured].filter(
    Boolean,
  ).length;
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Deepgram key: ${formatConfigured(deepgramConfigured)}`,
    `Deepgram default model: ${config.textToSpeech.deepgram.defaultModel}`,
    `9Router key: ${formatConfigured(nineRouterKeyConfigured)}`,
    "9Router base URL: configured",
    `9Router default model: ${config.textToSpeech.nineRouter.defaultModel ?? "not set"}`,
    `default format: ${config.textToSpeech.defaultFormat}`,
    `output directory: ${config.textToSpeech.outputDir}`,
  ];

  if (defaultProvider === "deepgram" && !deepgramConfigured) {
    return {
      name: "text-to-speech",
      status: "failed",
      details,
      message: "default text-to-speech provider is missing its key: deepgram",
    };
  }

  if (defaultProvider === "9router" && !nineRouterKeyConfigured) {
    return {
      name: "text-to-speech",
      status: "failed",
      details,
      message: "default text-to-speech provider is missing its key: 9router",
    };
  }

  if (defaultProvider === "9router" && !nineRouterModelConfigured) {
    return {
      name: "text-to-speech",
      status: "failed",
      details,
      message: "default text-to-speech provider is missing its model: 9router",
    };
  }

  if (!nineRouterKeyConfigured && nineRouterModelConfigured) {
    return {
      name: "text-to-speech",
      status: "failed",
      details,
      message: "9router default text-to-speech model requires its API key",
    };
  }

  if (configuredProviders === 0 && nineRouterKeyConfigured) {
    return {
      name: "text-to-speech",
      status: "warning",
      details,
      message:
        "9router has no default text-to-speech model; select it with an explicit model",
    };
  }

  if (configuredProviders === 0) {
    return {
      name: "text-to-speech",
      status: "warning",
      details,
      message: "no text-to-speech provider is configured",
    };
  }

  if (configuredProviders > 1 && !defaultProvider) {
    return {
      name: "text-to-speech",
      status: "warning",
      details,
      message:
        "multiple text-to-speech providers are configured; set BLIP_TTS_PROVIDER or use --provider",
    };
  }

  return { name: "text-to-speech", status: "ok", details };
}

function diagnoseWeatherCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.weather.defaultProvider ?? "open-meteo";
  const openMeteoConfigured = Boolean(config.weather.openMeteo.apiKey?.trim());
  const weatherApiConfigured = Boolean(
    config.weather.weatherApi.apiKey?.trim(),
  );
  const details = [
    `default provider: ${defaultProvider}`,
    `Open-Meteo customer key: ${formatConfigured(openMeteoConfigured)}`,
    `WeatherAPI key: ${formatConfigured(weatherApiConfigured)}`,
  ];

  if (defaultProvider === "weatherapi" && !weatherApiConfigured) {
    return {
      name: "weather",
      status: "failed",
      details,
      message: "default weather provider is missing its key: weatherapi",
    };
  }

  return { name: "weather", status: "ok", details };
}

function diagnoseDiscordCredentials(config: AppConfig): CredentialDiagnostic {
  const configured = Boolean(config.notifier.discord.webhookUrl?.trim());
  const details = [`webhook URL: ${formatConfigured(configured)}`];

  return configured
    ? { name: "discord", status: "ok", details }
    : {
        name: "discord",
        status: "warning",
        details,
        message: "Discord notifications are not configured",
      };
}

function diagnoseTelegramCredentials(config: AppConfig): CredentialDiagnostic {
  const tokenConfigured = Boolean(config.notifier.telegram.botToken?.trim());
  const chatIdConfigured = Boolean(config.notifier.telegram.chatId?.trim());
  const details = [
    `bot token: ${formatConfigured(tokenConfigured)}`,
    `chat ID: ${formatConfigured(chatIdConfigured)}`,
  ];

  if (tokenConfigured !== chatIdConfigured) {
    return {
      name: "telegram",
      status: "failed",
      details,
      message: "Telegram bot token and chat ID must be configured together",
    };
  }

  return tokenConfigured
    ? { name: "telegram", status: "ok", details }
    : {
        name: "telegram",
        status: "warning",
        details,
        message: "Telegram notifications are not configured",
      };
}

function formatConfigured(configured: boolean): "configured" | "missing" {
  return configured ? "configured" : "missing";
}

function printDependencyDiagnostic(
  diagnostic:
    | Aria2cDiagnostic
    | YtDlpDiagnostic
    | InstaloaderDiagnostic
    | FfmpegDiagnostic
    | LibheifDiagnostic
    | AudioPlayerDiagnostic
    | DocumentToolDiagnostic
    | RembgDiagnostic
    | MarkItDownDiagnostic,
  optional = false,
): void {
  const status = diagnostic.ok ? "ok" : optional ? "warning" : "failed";
  console.log(`${diagnostic.name}: ${status}`);
  console.log(`  configured: ${diagnostic.configuredBinary}`);

  if (diagnostic.resolvedPath) {
    console.log(`  path: ${diagnostic.resolvedPath}`);
  }

  if (diagnostic.version) {
    console.log(`  version: ${diagnostic.version}`);
  }

  if (diagnostic.error) {
    const label = optional ? "warning" : "error";
    console.error(`  ${label}: ${diagnostic.error}`);
  }

  if ("warnings" in diagnostic) {
    for (const warning of diagnostic.warnings) {
      console.error(`  warning: ${warning}`);
    }
  }

  if (!diagnostic.ok) {
    const suffix = optional
      ? ` to use optional ${diagnostic.name} features`
      : "";
    console.error(
      `Install ${diagnostic.name} and ensure it is available on PATH${suffix}.`,
    );
  }
}

function printCredentialDiagnostic(diagnostic: CredentialDiagnostic): void {
  console.log(`${diagnostic.name}: ${diagnostic.status}`);

  for (const detail of diagnostic.details) {
    console.log(`  ${detail}`);
  }

  if (diagnostic.message) {
    const label = diagnostic.status === "failed" ? "error" : "warning";
    console.error(`  ${label}: ${diagnostic.message}`);
  }
}
