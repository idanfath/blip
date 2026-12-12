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
    diagnoseGenerationCredentials(config, "image"),
    diagnoseGenerationCredentials(config, "video"),
    diagnoseBackgroundRemovalCredentials(config),
    diagnoseFetchCredentials(config),
    diagnoseParserCredentials(config, markItDownAvailable),
    diagnoseSearchCredentials(config),
    diagnoseNewsCredentials(config),
    diagnoseSpeechCredentials(config.speechToText),
    diagnoseSpeechCredentials(config.textToSpeech),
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

function diagnoseGenerationCredentials(
  config: AppConfig,
  name: "image" | "video",
): CredentialDiagnostic {
  const configured = Boolean(config[name].vertex.apiKey?.trim());
  const details = [
    `Bifrost key: ${formatConfigured(configured)}`,
    "Bifrost base URL: configured",
    `default model: ${config[name].vertex.defaultModel}`,
    "output directory: configured",
  ];

  if (!configured) {
    return {
      name,
      status: "warning",
      details,
      message: `Bifrost ${name} generation is not configured`,
    };
  }

  return { name, status: "ok", details };
}

function diagnoseFetchCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.fetch.defaultProvider;
  const exaConfigured = Boolean(config.fetch.exa.apiKey?.trim());
  const tavilyConfigured = Boolean(config.fetch.tavily.apiKey?.trim());
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Exa key: ${formatConfigured(exaConfigured)}`,
    `Tavily key: ${formatConfigured(tavilyConfigured)}`,
  ];

  return diagnoseProviders(
    "fetch",
    defaultProvider,
    { exa: exaConfigured, tavily: tavilyConfigured },
    details,
  );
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

  return diagnoseProviders(
    "parser",
    defaultProvider,
    {
      llamaparse: llamaParseConfigured,
      paddleocr: paddleOcrConfigured,
      markitdown: markItDownAvailable,
    },
    details,
  );
}

function diagnoseSearchCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.search.defaultProvider;
  const serperConfigured = Boolean(config.search.serper.apiKey?.trim());
  const tavilyConfigured = Boolean(config.search.tavily.apiKey?.trim());
  const exaConfigured = Boolean(config.search.exa.apiKey?.trim());
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `Serper key: ${formatConfigured(serperConfigured)}`,
    `Tavily key: ${formatConfigured(tavilyConfigured)}`,
    `Exa key: ${formatConfigured(exaConfigured)}`,
  ];

  return diagnoseProviders(
    "search",
    defaultProvider,
    { serper: serperConfigured, tavily: tavilyConfigured, exa: exaConfigured },
    details,
  );
}

function diagnoseNewsCredentials(config: AppConfig): CredentialDiagnostic {
  const defaultProvider = config.news.defaultProvider;
  const gnewsConfigured = Boolean(config.news.gnews.apiKey?.trim());
  const currentsConfigured = Boolean(config.news.currents.apiKey?.trim());
  const newsDataConfigured = Boolean(config.news.newsdata.apiKey?.trim());
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `GNews key: ${formatConfigured(gnewsConfigured)}`,
    `Currents key: ${formatConfigured(currentsConfigured)}`,
    `NewsData key: ${formatConfigured(newsDataConfigured)}`,
  ];

  return diagnoseProviders(
    "news",
    defaultProvider,
    {
      gnews: gnewsConfigured,
      currents: currentsConfigured,
      newsdata: newsDataConfigured,
    },
    details,
  );
}

function diagnoseProviders(
  name: "fetch" | "parser" | "search" | "news",
  defaultProvider: string | undefined,
  available: Record<string, boolean>,
  details: string[],
): CredentialDiagnostic {
  if (defaultProvider && !available[defaultProvider]) {
    const missing = defaultProvider === "markitdown" ? "executable" : "key";
    return {
      name,
      status: "failed",
      details,
      message: `default ${name} provider is missing its ${missing}: ${defaultProvider}`,
    };
  }
  const count = Object.values(available).filter(Boolean).length;
  if (count === 0) {
    return {
      name,
      status: "warning",
      details,
      message:
        name === "search"
          ? "no search provider keys are configured"
          : `no ${name} providers are configured`,
    };
  }
  if (count > 1 && !defaultProvider) {
    return {
      name,
      status: "warning",
      details,
      message: `multiple ${name} providers are configured; set BLIP_${name.toUpperCase()}_PROVIDER or use --provider`,
    };
  }
  return { name, status: "ok", details };
}

function diagnoseSpeechCredentials(
  config: AppConfig["speechToText"] | AppConfig["textToSpeech"],
): CredentialDiagnostic {
  const transcribing = "groq" in config;
  const name = transcribing ? "speech-to-text" : "text-to-speech";
  const primary = transcribing ? config.groq : config.deepgram;
  const label = transcribing ? "Groq" : "Deepgram";
  const { defaultProvider, nineRouter } = config;
  const primaryConfigured = Boolean(primary.apiKey?.trim());
  const routerKey = Boolean(nineRouter.apiKey?.trim());
  const routerModel = Boolean(nineRouter.defaultModel?.trim());
  const details = [
    `default provider: ${defaultProvider ?? "not set"}`,
    `${label} key: ${formatConfigured(primaryConfigured)}`,
    `${label} default model: ${primary.defaultModel}`,
    `9Router key: ${formatConfigured(routerKey)}`,
    "9Router base URL: configured",
    `9Router default model: ${nineRouter.defaultModel ?? "not set"}`,
  ];
  if (!transcribing) {
    details.push(
      `default format: ${config.defaultFormat}`,
      `output directory: ${config.outputDir}`,
    );
  }
  if (
    defaultProvider &&
    !(defaultProvider === "9router" ? routerKey : primaryConfigured)
  ) {
    return {
      name,
      status: "failed",
      details,
      message: `default ${name} provider is missing its key: ${defaultProvider}`,
    };
  }
  if (defaultProvider === "9router" && !routerModel) {
    return {
      name,
      status: "failed",
      details,
      message: `default ${name} provider is missing its model: 9router`,
    };
  }
  if (!routerKey && routerModel) {
    return {
      name,
      status: "failed",
      details,
      message: `9router default ${name} model requires its API key`,
    };
  }
  if (!primaryConfigured && !routerModel) {
    return {
      name,
      status: "warning",
      details,
      message: routerKey
        ? `9router has no default ${name} model; select it with an explicit model`
        : `no ${name} provider is configured`,
    };
  }
  if (primaryConfigured && routerModel && !defaultProvider) {
    const variable = transcribing ? "BLIP_STT_PROVIDER" : "BLIP_TTS_PROVIDER";
    return {
      name,
      status: "warning",
      details,
      message: `multiple ${name} providers are configured; set ${variable} or use --provider`,
    };
  }
  return { name, status: "ok", details };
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
