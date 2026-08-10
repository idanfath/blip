import type { SqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import {
  defaultTextToSpeechModelCatalogCacheTtlMs,
  validateDeepgramTextToSpeechModel,
  validateNineRouterTextToSpeechModel,
  type TextToSpeechConfig,
} from "./config.ts";
import type { DeepgramTextToSpeechProvider } from "./providers/deepgram.ts";
import type { NineRouterTextToSpeechProvider } from "./providers/nine-router.ts";
import {
  textToSpeechFormats,
  type ListTextToSpeechModelsRequest,
  type TextToSpeechFormat,
  type TextToSpeechModelCatalog,
  type TextToSpeechProvider,
  type TextToSpeechRequest,
  type TextToSpeechResult,
} from "./types.ts";

type DeepgramCapability = Pick<
  DeepgramTextToSpeechProvider,
  "config" | "listModels" | "synthesize"
>;

type NineRouterCapability = Pick<
  NineRouterTextToSpeechProvider,
  "config" | "listModels" | "synthesize"
>;

type ResultCache = Pick<SqliteCache, "get" | "set">;

type TextToSpeechServiceDependencies = {
  cache?: ResultCache;
  writeOutputFile: (
    path: string,
    contents: string | Uint8Array,
    options?: WriteOutputFileOptions,
  ) => Promise<void>;
};

const MODEL_CATALOG_CACHE_NAMESPACE = "tts-model-catalog:v1";

export class TextToSpeechService {
  private readonly dependencies: TextToSpeechServiceDependencies;
  private readonly modelCatalogCacheTtlMs: number;

  constructor(
    readonly deepgram: DeepgramCapability,
    readonly nineRouter: NineRouterCapability,
    readonly config: Pick<
      TextToSpeechConfig,
      | "outputDir"
      | "defaultFormat"
      | "defaultProvider"
      | "modelCatalogCacheTtlMs"
    >,
    dependencies: Partial<TextToSpeechServiceDependencies> = {},
  ) {
    this.dependencies = {
      cache: dependencies.cache,
      writeOutputFile: dependencies.writeOutputFile ?? writeOutputFile,
    };
    this.modelCatalogCacheTtlMs =
      config.modelCatalogCacheTtlMs ??
      defaultTextToSpeechModelCatalogCacheTtlMs;

    if (
      !Number.isSafeInteger(this.modelCatalogCacheTtlMs) ||
      this.modelCatalogCacheTtlMs < 1
    ) {
      throw new TypeError(
        "text-to-speech model cache TTL must be a positive integer",
      );
    }
  }

  async listModels(
    request: ListTextToSpeechModelsRequest,
  ): Promise<TextToSpeechModelCatalog> {
    const language =
      request.language === undefined
        ? undefined
        : validateTextToSpeechModelLanguageFilter(request.language);
    const route = request.route?.trim().toLowerCase();
    const key = JSON.stringify([request.provider, route ?? null]);
    let catalog =
      request.fresh === true
        ? undefined
        : this.dependencies.cache?.get<TextToSpeechModelCatalog>(
            MODEL_CATALOG_CACHE_NAMESPACE,
            key,
          );

    if (catalog === undefined) {
      catalog =
        request.provider === "deepgram"
          ? await this.deepgram.listModels({
              route: request.route,
              signal: request.signal,
            })
          : await this.nineRouter.listModels({
              route: request.route,
              signal: request.signal,
            });

      if (
        !catalog.routes.some((catalogRoute) => catalogRoute.warnings?.length)
      ) {
        this.dependencies.cache?.set(
          MODEL_CATALOG_CACHE_NAMESPACE,
          key,
          catalog,
          this.modelCatalogCacheTtlMs,
        );
      }
    }

    return language === undefined
      ? catalog
      : filterTextToSpeechModelCatalog(catalog, language);
  }

  async synthesize(request: TextToSpeechRequest): Promise<TextToSpeechResult> {
    const runtimeProvider = (request as { provider?: unknown }).provider;
    const runtimeModel = (request as { model?: unknown }).model;

    if (
      runtimeProvider !== undefined &&
      runtimeProvider !== "deepgram" &&
      runtimeProvider !== "9router"
    ) {
      throw new TypeError(
        `unknown text-to-speech provider: ${runtimeProvider}`,
      );
    }

    if (runtimeModel !== undefined && request.provider === undefined) {
      throw new TypeError(
        "text-to-speech model selection requires an explicit provider",
      );
    }

    if (request.overwrite === true && request.outputPath === undefined) {
      throw new TypeError("text-to-speech overwrite requires an output path");
    }

    const format = validateTextToSpeechFormat(
      request.format ?? this.config.defaultFormat,
    );
    const outputPath =
      request.outputPath === undefined
        ? undefined
        : validateOutputPath(request.outputPath, format);
    const selectedProvider = request.provider ?? this.config.defaultProvider;
    const nineRouterModel =
      request.provider === "9router"
        ? (request.model ?? this.nineRouter.config.defaultModel)
        : this.nineRouter.config.defaultModel;
    const provider = selectTextToSpeechProvider(
      request.provider,
      this.config.defaultProvider,
      Boolean(this.deepgram.config.apiKey?.trim()),
      Boolean(
        this.nineRouter.config.apiKey?.trim() &&
          (selectedProvider === "9router" || nineRouterModel?.trim()),
      ),
    );
    let result: TextToSpeechResult;

    if (provider === "deepgram") {
      const model = validateDeepgramTextToSpeechModel(
        request.provider === "deepgram" && request.model
          ? request.model
          : this.deepgram.config.defaultModel,
      );
      result = await this.deepgram.synthesize({
        text: request.text,
        model,
        format,
        speed: request.speed,
        signal: request.signal,
      });
      enforceTextToSpeechResult(result, provider, model, format);
    } else {
      if (nineRouterModel === undefined) {
        throw new Error(
          "9Router text-to-speech model is not configured; provide one explicitly or set BLIP_9ROUTER_TTS_MODEL",
        );
      }

      const model = validateNineRouterTextToSpeechModel(nineRouterModel);
      result = await this.nineRouter.synthesize({
        text: request.text,
        model,
        format,
        speed: request.speed,
        signal: request.signal,
      });
      enforceTextToSpeechResult(result, provider, model, format);
    }

    if (outputPath === undefined) {
      return result;
    }

    const bytes = new Uint8Array(await result.audio.arrayBuffer());

    try {
      await this.dependencies.writeOutputFile(outputPath, bytes, {
        overwrite: request.overwrite === true,
      });
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(
          `text-to-speech output file already exists: ${outputPath}`,
        );
      }

      throw error;
    }

    return { ...result, outputPath };
  }
}

export function selectTextToSpeechProvider(
  requested: TextToSpeechProvider | undefined,
  defaultProvider: TextToSpeechProvider | undefined,
  deepgramConfigured: boolean,
  nineRouterConfigured: boolean,
): TextToSpeechProvider {
  const selected = requested ?? defaultProvider;

  if (selected === "deepgram") {
    if (!deepgramConfigured) {
      throw new Error("text-to-speech provider is not configured: deepgram");
    }

    return selected;
  }

  if (selected === "9router") {
    if (!nineRouterConfigured) {
      throw new Error("text-to-speech provider is not configured: 9router");
    }

    return selected;
  }

  if (deepgramConfigured && nineRouterConfigured) {
    throw new Error(
      "multiple text-to-speech providers are configured; set BLIP_TTS_PROVIDER or select one explicitly",
    );
  }

  if (deepgramConfigured) {
    return "deepgram";
  }

  if (nineRouterConfigured) {
    return "9router";
  }

  throw new Error("no text-to-speech providers are configured");
}

export function validateTextToSpeechFormat(value: unknown): TextToSpeechFormat {
  if (
    typeof value !== "string" ||
    !(textToSpeechFormats as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `text-to-speech format must be one of: ${textToSpeechFormats.join(", ")}`,
    );
  }

  return value as TextToSpeechFormat;
}

function enforceTextToSpeechResult(
  result: TextToSpeechResult,
  provider: TextToSpeechProvider,
  model: string,
  format: TextToSpeechFormat,
): void {
  if (
    result.provider !== provider ||
    result.model !== model ||
    result.format !== format
  ) {
    throw new Error("text-to-speech provider returned an inconsistent result");
  }
}

function validateTextToSpeechModelLanguageFilter(value: string): string {
  const normalized = value.trim().toLowerCase();

  if (!normalized) {
    throw new TypeError(
      "text-to-speech model language filter must not be empty",
    );
  }

  return normalized;
}

function filterTextToSpeechModelCatalog(
  catalog: TextToSpeechModelCatalog,
  language: string,
): TextToSpeechModelCatalog {
  const matches = (
    languages: readonly string[],
    languageNames: readonly string[],
    locale?: string,
  ) =>
    [...languages, ...languageNames, ...(locale ? [locale] : [])].some(
      (value) => value.toLowerCase() === language,
    );

  return {
    ...catalog,
    routes: catalog.routes.map((route) => ({
      ...route,
      models: route.models.filter(
        (model) =>
          model.languages.length === 0 ||
          matches(model.languages, model.languageNames, model.locale),
      ),
      ...(route.voices === undefined
        ? {}
        : {
            voices: route.voices.filter((voice) =>
              matches(voice.languages, voice.languageNames),
            ),
          }),
    })),
  };
}

function validateOutputPath(value: string, format: TextToSpeechFormat): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("text-to-speech output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== `.${format}`) {
    throw new TypeError(
      `text-to-speech output path must use the .${format} extension`,
    );
  }

  return resolve(outputPath);
}
