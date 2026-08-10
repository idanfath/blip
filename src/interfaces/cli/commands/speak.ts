import { extname, resolve } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import {
  textToSpeechFormats,
  textToSpeechProviders,
  validateDeepgramTextToSpeechModel,
  validateNineRouterTextToSpeechModel,
  type TextToSpeechFormat,
  type TextToSpeechModelCatalog,
  type TextToSpeechProvider,
  type TextToSpeechRequest,
  type TextToSpeechRouteCatalog,
} from "@src/services/text-to-speech/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedSpeakSynthesisCommand = {
  operation: "synthesize";
  text: string;
  provider?: TextToSpeechProvider;
  model?: string;
  format?: TextToSpeechFormat;
  speed?: number;
  outputPath?: string;
  overwrite: boolean;
  play: boolean;
};

export type ParsedSpeakModelListCommand = {
  operation: "list-models";
  provider: TextToSpeechProvider;
  route?: string;
  language?: string;
  fresh: boolean;
  json: boolean;
};

export type ParsedSpeakCommand =
  | ParsedSpeakSynthesisCommand
  | ParsedSpeakModelListCommand;

export async function runSpeak(args: readonly string[]): Promise<number> {
  const parsed = parseSpeakCommand(args);
  const config = createAppConfig();
  const blip = createBlip(config);

  if (parsed.operation === "list-models") {
    const catalog = await blip.textToSpeech.listModels({
      provider: parsed.provider,
      route: parsed.route,
      language: parsed.language,
      fresh: parsed.fresh,
    });

    process.stdout.write(
      parsed.json
        ? `${JSON.stringify(catalog, null, 2)}\n`
        : formatTextToSpeechModelCatalog(
            catalog,
            parsed.route !== undefined || parsed.language !== undefined,
          ),
    );
    return 0;
  }

  const format = parsed.format ?? config.textToSpeech.defaultFormat;
  const outputPath = parsed.play
    ? parsed.outputPath
    : (parsed.outputPath ??
      createDefaultSpeechOutputPath(config.textToSpeech.outputDir, format));
  const common = {
    text: parsed.text,
    format,
    speed: parsed.speed,
    outputPath,
    overwrite: parsed.overwrite,
  };
  const request: TextToSpeechRequest =
    parsed.provider === "deepgram"
      ? {
          ...common,
          provider: "deepgram",
          model: parsed.model,
        }
      : parsed.provider === "9router"
        ? {
            ...common,
            provider: "9router",
            model: parsed.model,
          }
        : common;

  if (parsed.play) {
    const result = await blip.workflows.speakAndPlay.run(request);
    process.stdout.write(
      result.speech.outputPath ? `${result.speech.outputPath}\n` : "played\n",
    );
    return 0;
  }

  const result = await blip.textToSpeech.synthesize(request);

  if (!result.outputPath) {
    throw new Error("text-to-speech command did not produce an output file");
  }

  process.stdout.write(`${result.outputPath}\n`);
  return 0;
}

export function parseSpeakCommand(args: readonly string[]): ParsedSpeakCommand {
  let text: string | undefined;
  let startIndex = 0;

  if (args[0] && !args[0].startsWith("--")) {
    text = args[0];
    startIndex = 1;
  }

  let provider: TextToSpeechProvider | undefined;
  let rawModel: string | undefined;
  let format: TextToSpeechFormat | undefined;
  let speed: number | undefined;
  let outputPath: string | undefined;
  let route: string | undefined;
  let language: string | undefined;
  let overwrite = false;
  let play = false;
  let listModels = false;
  let fresh = false;
  let json = false;

  for (let index = startIndex; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--model") {
      rawModel = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--format") {
      format = readFormat(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--speed") {
      speed = readSpeed(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--route") {
      route = readOptionValue(args, ++index, option).trim();
      continue;
    }

    if (option === "--language") {
      language = readOptionValue(args, ++index, option).trim();
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--play") {
      play = true;
      continue;
    }

    if (option === "--list-models") {
      listModels = true;
      continue;
    }

    if (option === "--fresh") {
      fresh = true;
      continue;
    }

    if (option === "--json") {
      json = true;
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  if (listModels) {
    if (text !== undefined) {
      throw new CliUsageError("--list-models does not accept synthesis text");
    }

    if (provider === undefined) {
      throw new CliUsageError("--list-models requires --provider");
    }

    if (
      rawModel !== undefined ||
      format !== undefined ||
      speed !== undefined ||
      outputPath !== undefined ||
      overwrite ||
      play
    ) {
      throw new CliUsageError(
        "--list-models cannot be combined with synthesis options",
      );
    }

    return {
      operation: "list-models",
      provider,
      ...(route ? { route } : {}),
      ...(language ? { language } : {}),
      fresh,
      json,
    };
  }

  if (fresh) {
    throw new CliUsageError("--fresh requires --list-models");
  }

  if (!text?.trim()) {
    throw new CliUsageError("text-to-speech text is required");
  }

  if (route !== undefined || language !== undefined || json) {
    throw new CliUsageError(
      "--route, --language, and --json require --list-models",
    );
  }

  if (rawModel !== undefined && provider === undefined) {
    throw new CliUsageError("--model requires an explicit --provider");
  }

  if (provider === "9router" && speed !== undefined) {
    throw new CliUsageError(
      "--speed is not supported by 9Router text-to-speech",
    );
  }

  if (provider === "9router" && format !== undefined && format !== "mp3") {
    throw new CliUsageError("9Router text-to-speech supports only MP3 output");
  }

  if (overwrite && outputPath === undefined) {
    throw new CliUsageError("--force requires --out");
  }

  const outputFormat = outputPath
    ? readOutputPathFormat(outputPath)
    : undefined;

  if (format && outputFormat && format !== outputFormat) {
    throw new CliUsageError(
      `--format ${format} does not match output extension .${outputFormat}`,
    );
  }

  if (provider === "9router" && outputFormat && outputFormat !== "mp3") {
    throw new CliUsageError("9Router text-to-speech supports only MP3 output");
  }

  return {
    operation: "synthesize",
    text: text.trim(),
    provider,
    model:
      rawModel === undefined || provider === undefined
        ? undefined
        : readModel(rawModel, provider),
    format: format ?? outputFormat,
    speed,
    outputPath,
    overwrite,
    play,
  };
}

export function formatTextToSpeechModelCatalog(
  catalog: TextToSpeechModelCatalog,
  detailed: boolean = false,
): string {
  if (!detailed) {
    const rows = catalog.routes.map((route) => [
      route.route,
      readRouteSources(route),
      formatRouteAvailability(route),
    ]);
    const warnings = catalog.routes.flatMap((route) => route.warnings ?? []);

    return [
      formatTable(["ROUTE", "SOURCE", "AVAILABLE"], rows),
      "",
      "Use --route <route> to show full entries.",
      ...(warnings.length === 0
        ? []
        : ["", ...warnings.map((warning) => `warning: ${warning}`)]),
      "",
    ].join("\n");
  }

  const sections = catalog.routes.map(formatDetailedRoute);
  return `${sections.join("\n\n")}\n`;
}

export function createDefaultSpeechOutputPath(
  outputDir: string,
  format: TextToSpeechFormat,
  now: number = Date.now(),
): string {
  return resolve(outputDir, `speech-${now}.${format}`);
}

function formatDetailedRoute(route: TextToSpeechRouteCatalog): string {
  const lines = [`ROUTE ${route.route}`];

  if (route.route === "inworld") {
    lines.push(
      "",
      "MODELS",
      formatTable(
        ["MODEL", "SOURCE"],
        route.models.map((model) => [model.model, model.source]),
      ),
    );

    if (route.voices && route.voices.length > 0) {
      lines.push(
        "",
        "VOICES",
        formatTable(
          ["VOICE", "LANGUAGE", "GENDER", "SOURCE"],
          route.voices.map((voice) => [
            voice.voice,
            formatLanguages(voice.languageNames, voice.languages),
            voice.gender ?? "",
            voice.source,
          ]),
        ),
      );
    }

    lines.push(
      "",
      "Usage: inworld/<model>/<voice>",
      "Example: inworld/inworld-tts-1.5-mini/Shaun",
    );
  } else if (route.route === "edge-tts") {
    lines.push(
      "",
      formatTable(
        ["MODEL", "LANGUAGE", "LOCALE", "VOICE", "GENDER", "SOURCE"],
        route.models.map((model) => [
          model.model,
          formatLanguages(model.languageNames, model.languages),
          model.locale ?? "",
          model.voice ?? model.name ?? "",
          model.gender ?? "",
          model.source,
        ]),
      ),
    );
  } else if (route.route === "google-tts") {
    lines.push(
      "",
      formatTable(
        ["MODEL", "LANGUAGE", "SOURCE"],
        route.models.map((model) => [
          model.model,
          formatLanguages(model.languageNames, model.languages),
          model.source,
        ]),
      ),
    );
  } else {
    lines.push(
      "",
      formatTable(
        ["MODEL", "FAMILY", "LANGUAGE", "SOURCE"],
        route.models.map((model) => [
          model.model,
          model.family ?? "",
          formatLanguages(model.languageNames, model.languages),
          model.source,
        ]),
      ),
    );
  }

  if (
    route.models.length === 0 &&
    (!route.voices || route.voices.length === 0)
  ) {
    lines.push("", "No matching models found.");
  }

  for (const warning of route.warnings ?? []) {
    lines.push("", `warning: ${warning}`);
  }

  return lines.join("\n");
}

function formatTable(
  headers: readonly string[],
  rows: readonly string[][],
): string {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0)),
  );
  const formatRow = (row: readonly string[]) =>
    row
      .map((value, index) => value.padEnd(widths[index] ?? value.length))
      .join("  ")
      .trimEnd();

  return [formatRow(headers), ...rows.map(formatRow)].join("\n");
}

function readRouteSources(route: TextToSpeechRouteCatalog): string {
  const sources = new Set([
    ...route.models.map((model) => model.source),
    ...(route.voices ?? []).map((voice) => voice.source),
  ]);
  return [...sources].join("+") || "unavailable";
}

function formatRouteAvailability(route: TextToSpeechRouteCatalog): string {
  const languageCount = new Set(
    route.models.flatMap((model) =>
      model.languages.map((value) => value.split("-")[0]),
    ),
  ).size;

  if (route.route === "edge-tts") {
    return `${route.models.length} voices across ${languageCount} languages`;
  }

  if (route.route === "google-tts") {
    return `${route.models.length} language models`;
  }

  if (route.voices) {
    return `${route.models.length} models, ${route.voices.length} voices`;
  }

  return `${route.models.length} models`;
}

function formatLanguages(
  names: readonly string[],
  codes: readonly string[],
): string {
  return names.length > 0 ? names.join(", ") : codes.join(", ");
}

function readProvider(value: string): TextToSpeechProvider {
  if (!(textToSpeechProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown text-to-speech provider: ${value}`);
  }

  return value as TextToSpeechProvider;
}

function readModel(value: string, provider: TextToSpeechProvider): string {
  try {
    return provider === "deepgram"
      ? validateDeepgramTextToSpeechModel(value)
      : validateNineRouterTextToSpeechModel(value);
  } catch (error) {
    throw new CliUsageError(
      error instanceof Error
        ? error.message
        : `invalid ${provider} text-to-speech model`,
    );
  }
}

function readFormat(value: string): TextToSpeechFormat {
  if (!(textToSpeechFormats as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown text-to-speech format: ${value}`);
  }

  return value as TextToSpeechFormat;
}

function readOutputPathFormat(value: string): TextToSpeechFormat {
  const extension = extname(value).slice(1).toLowerCase();

  if (!(textToSpeechFormats as readonly string[]).includes(extension)) {
    throw new CliUsageError(
      `text-to-speech output extension must be one of: ${textToSpeechFormats.join(", ")}`,
    );
  }

  return extension as TextToSpeechFormat;
}

function readSpeed(value: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0.7 || parsed > 1.5) {
    throw new CliUsageError("--speed must be between 0.7 and 1.5");
  }

  return parsed;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
