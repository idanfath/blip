import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import {
  deepgramTextToSpeechRoutes,
  knownDeepgramFluxTextToSpeechModels,
  validateDeepgramTextToSpeechModel,
  type DeepgramTextToSpeechConfig,
  type DeepgramTextToSpeechRoute,
} from "../config.ts";
import type {
  DeepgramProviderTextToSpeechRequest,
  DeepgramTextToSpeechResult,
  ProviderTextToSpeechModelListRequest,
  TextToSpeechFormat,
  TextToSpeechModelCatalog,
  TextToSpeechModelCatalogEntry,
} from "../types.ts";

const deepgramApiOrigin = "https://api.deepgram.com";
const maximumTextCharacters = 2000;

const formatSettings: Record<
  TextToSpeechFormat,
  {
    encoding: string;
    container?: string;
    contentType: string;
  }
> = {
  mp3: { encoding: "mp3", contentType: "audio/mpeg" },
  wav: {
    encoding: "linear16",
    container: "wav",
    contentType: "audio/wav",
  },
  ogg: {
    encoding: "opus",
    container: "ogg",
    contentType: "audio/ogg",
  },
  flac: { encoding: "flac", contentType: "audio/flac" },
  aac: { encoding: "aac", contentType: "audio/aac" },
};

export class DeepgramTextToSpeechProvider {
  constructor(
    readonly config: DeepgramTextToSpeechConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async listModels(
    request: ProviderTextToSpeechModelListRequest = {},
  ): Promise<TextToSpeechModelCatalog> {
    const route = validateDeepgramModelListRoute(request.route);
    const routes = [];

    if (route === undefined || route === "aura") {
      const credential = this.config.apiKey?.trim();

      if (!credential) {
        throw new Error("Deepgram API key is not configured");
      }

      routes.push({
        route: "aura",
        models: await this.fetchAuraModels(credential, request.signal),
      });
    }

    if (route === undefined || route === "flux") {
      routes.push({
        route: "flux",
        models: createBuiltInFluxModels(),
      });
    }

    return { provider: "deepgram", routes };
  }

  async synthesize(
    request: DeepgramProviderTextToSpeechRequest,
  ): Promise<DeepgramTextToSpeechResult> {
    const startedAt = performance.now();
    const credential = this.config.apiKey?.trim();

    if (!credential) {
      throw new Error("Deepgram API key is not configured");
    }

    const model = validateDeepgramTextToSpeechModel(request.model);
    const text = validateText(request.text);
    const speed = validateSpeed(request.speed, model);
    const settings = readFormatSettings(request.format);
    const url = new URL(
      model.startsWith("flux-") ? "/v2/speak" : "/v1/speak",
      deepgramApiOrigin,
    );

    url.searchParams.set("model", model);
    url.searchParams.set("encoding", settings.encoding);

    if (settings.container) {
      url.searchParams.set("container", settings.container);
    }

    if (speed !== undefined) {
      url.searchParams.set("speed", String(speed));
    }

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            Authorization: `Token ${credential}`,
            "Content-Type": "application/json",
            "User-Agent": "Blip/1.0",
          },
          body: JSON.stringify({ text }),
          signal: request.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (request.signal?.aborted) {
        throw new Error("Deepgram text-to-speech request was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Deepgram text-to-speech request timed out");
      }

      throw new Error("Deepgram text-to-speech request failed");
    }

    if (!response.ok) {
      throw createDeepgramStatusError(response.status);
    }

    const contentType = normalizeContentType(
      response.headers.get("content-type"),
    );

    if (contentType !== settings.contentType) {
      throw new Error(
        "Deepgram text-to-speech returned an unexpected content type",
      );
    }

    const bytes = new Uint8Array(await response.arrayBuffer());

    if (bytes.byteLength === 0) {
      throw new Error("Deepgram text-to-speech returned empty audio");
    }

    const characterCount = readCharacterCount(
      response.headers.get("dg-char-count"),
    );

    return {
      provider: "deepgram",
      model,
      format: request.format,
      contentType,
      audio: new Blob([bytes], { type: contentType }),
      ...(characterCount === undefined ? {} : { characterCount }),
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  private async fetchAuraModels(
    credential: string,
    signal?: AbortSignal,
  ): Promise<TextToSpeechModelCatalogEntry[]> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        new URL("/v1/models", deepgramApiOrigin),
        {
          headers: {
            Authorization: `Token ${credential}`,
            "User-Agent": "Blip/1.0",
          },
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (signal?.aborted) {
        throw new Error("Deepgram model listing was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Deepgram model listing timed out");
      }

      throw new Error("Deepgram model listing failed");
    }

    if (!response.ok) {
      throw createDeepgramModelListStatusError(response.status);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Deepgram model listing returned invalid JSON");
    }

    return readDeepgramAuraModels(payload);
  }
}

function validateDeepgramModelListRoute(
  value: string | undefined,
): DeepgramTextToSpeechRoute | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();

  if (!(deepgramTextToSpeechRoutes as readonly string[]).includes(normalized)) {
    throw new TypeError(
      `Deepgram model-list route must be one of: ${deepgramTextToSpeechRoutes.join(", ")}`,
    );
  }

  return normalized as DeepgramTextToSpeechRoute;
}

function createBuiltInFluxModels(): TextToSpeechModelCatalogEntry[] {
  return knownDeepgramFluxTextToSpeechModels.map((model) => {
    const parts = model.split("-");
    const language = parts.at(-1) ?? "";
    const voice = parts[1] ?? model;

    return {
      model,
      source: "built-in",
      name: capitalize(voice),
      family: "Flux",
      languages: [language],
      languageNames: [readLanguageName(language)],
      voice: capitalize(voice),
    };
  });
}

function readDeepgramAuraModels(
  payload: unknown,
): TextToSpeechModelCatalogEntry[] {
  if (!isRecord(payload) || !Array.isArray(payload.tts)) {
    throw new Error("Deepgram model listing returned an invalid response");
  }

  const languageNames = isRecord(payload.languages) ? payload.languages : {};
  const models: TextToSpeechModelCatalogEntry[] = [];

  for (const entry of payload.tts) {
    if (!isRecord(entry) || typeof entry.canonical_name !== "string") {
      continue;
    }

    let model: string;

    try {
      model = validateDeepgramTextToSpeechModel(entry.canonical_name);
    } catch {
      continue;
    }

    if (!model.startsWith("aura-")) {
      continue;
    }

    const languages = Array.isArray(entry.languages)
      ? entry.languages.filter(
          (value): value is string => typeof value === "string",
        )
      : [];
    const metadata = isRecord(entry.metadata) ? entry.metadata : {};
    const name =
      typeof metadata.display_name === "string"
        ? metadata.display_name
        : typeof entry.name === "string"
          ? capitalize(entry.name)
          : model;
    const tags = Array.isArray(metadata.tags)
      ? metadata.tags.filter(
          (value): value is string => typeof value === "string",
        )
      : [];
    const gender = tags.includes("feminine")
      ? "female"
      : tags.includes("masculine")
        ? "male"
        : undefined;

    models.push({
      model,
      source: "dynamic",
      name,
      family:
        typeof entry.architecture === "string"
          ? formatArchitecture(entry.architecture)
          : "Aura",
      languages,
      languageNames: languages.map((language) => {
        const configuredName = languageNames[language];
        return typeof configuredName === "string"
          ? configuredName
          : readLanguageName(language);
      }),
      voice: name,
      ...(gender === undefined ? {} : { gender }),
    });
  }

  if (models.length === 0) {
    throw new Error("Deepgram model listing returned no Aura models");
  }

  return models.sort((left, right) => left.model.localeCompare(right.model));
}

function formatArchitecture(value: string): string {
  return value
    .split("-")
    .map((part) => (part === "aura" ? "Aura" : part))
    .join(" ");
}

function readLanguageName(language: string): string {
  try {
    return (
      new Intl.DisplayNames(["en"], { type: "language" }).of(language) ??
      language
    );
  } catch {
    return language;
  }
}

function capitalize(value: string): string {
  return value ? `${value[0]?.toUpperCase() ?? ""}${value.slice(1)}` : value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createDeepgramModelListStatusError(status: number): Error {
  if (status === 401) {
    return new Error("Deepgram API key is invalid or unauthorized");
  }

  if (status === 403) {
    return new Error("Deepgram model listing is forbidden");
  }

  if (status === 429) {
    return new Error("Deepgram model listing was rate limited");
  }

  if (status >= 500) {
    return new Error("Deepgram model listing is unavailable");
  }

  return new Error(`Deepgram model listing failed with status ${status}`);
}

function validateText(value: string): string {
  if (typeof value !== "string") {
    throw new TypeError("text-to-speech text must be a string");
  }

  const text = value.trim();

  if (!text) {
    throw new TypeError("text-to-speech text must not be empty");
  }

  if (Array.from(text).length > maximumTextCharacters) {
    throw new TypeError(
      `Deepgram text-to-speech text must not exceed ${maximumTextCharacters} characters`,
    );
  }

  return text;
}

function readFormatSettings(format: TextToSpeechFormat) {
  const settings = formatSettings[format];

  if (!settings) {
    throw new TypeError("unsupported Deepgram text-to-speech format");
  }

  return settings;
}

function validateSpeed(
  value: number | undefined,
  model: string,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (model.startsWith("flux-")) {
    throw new TypeError(
      "Deepgram Flux batch text-to-speech does not support speed control",
    );
  }

  if (!Number.isFinite(value) || value < 0.7 || value > 1.5) {
    throw new TypeError(
      "Deepgram text-to-speech speed must be between 0.7 and 1.5",
    );
  }

  return value;
}

function normalizeContentType(value: string | null): string | undefined {
  return value?.split(";", 1)[0]?.trim().toLowerCase() || undefined;
}

function readCharacterCount(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function createDeepgramStatusError(status: number): Error {
  if (status === 400) {
    return new Error("Deepgram rejected the text-to-speech request");
  }

  if (status === 401) {
    return new Error("Deepgram API key is invalid or unauthorized");
  }

  if (status === 402) {
    return new Error("Deepgram account has insufficient credits");
  }

  if (status === 403) {
    return new Error("Deepgram model access is forbidden");
  }

  if (status === 413) {
    return new Error("Deepgram text-to-speech input is too large");
  }

  if (status === 415) {
    return new Error("Deepgram rejected the text-to-speech content type");
  }

  if (status === 422) {
    return new Error("Deepgram could not process the text-to-speech input");
  }

  if (status === 429) {
    return new Error("Deepgram text-to-speech was rate limited");
  }

  if (status >= 500) {
    return new Error("Deepgram text-to-speech service is unavailable");
  }

  return new Error(`Deepgram text-to-speech failed with status ${status}`);
}
