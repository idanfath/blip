import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import { normalizeNineRouterBaseUrl } from "@src/shared/nine-router/client.ts";

import {
  knownNineRouterInworldTextToSpeechModels,
  nineRouterGoogleTextToSpeechLanguages,
  nineRouterTextToSpeechRoutes,
  readNineRouterTextToSpeechRoute,
  validateNineRouterTextToSpeechModel,
  type NineRouterTextToSpeechConfig,
  type NineRouterTextToSpeechRoute,
} from "../config.ts";
import type {
  NineRouterProviderTextToSpeechRequest,
  NineRouterTextToSpeechResult,
  ProviderTextToSpeechModelListRequest,
  TextToSpeechModelCatalog,
  TextToSpeechModelCatalogEntry,
  TextToSpeechVoiceCatalogEntry,
} from "../types.ts";
import { nineRouterEdgeTextToSpeechMaximumCharacters } from "./nine-router/edge-tts.ts";
import { nineRouterGoogleTextToSpeechMaximumCharacters } from "./nine-router/google-tts.ts";
import { nineRouterInworldTextToSpeechMaximumCharacters } from "./nine-router/inworld.ts";

const acceptedMp3ContentTypes = new Set(["audio/mp3", "audio/mpeg"]);
const edgeVoiceCatalogUrl =
  "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=6A5AA1D4EAFF4E9FB37E23D68491D6F4";

export class NineRouterTextToSpeechProvider {
  constructor(
    readonly config: NineRouterTextToSpeechConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async listModels(
    request: ProviderTextToSpeechModelListRequest = {},
  ): Promise<TextToSpeechModelCatalog> {
    const route = validateNineRouterModelListRoute(request.route);
    const routes = [];

    if (route === undefined || route === "edge-tts") {
      routes.push({
        route: "edge-tts",
        models: await this.fetchEdgeModels(request.signal),
      });
    }

    if (route === undefined || route === "google-tts") {
      routes.push({
        route: "google-tts",
        models: createGoogleModels(),
      });
    }

    if (route === undefined || route === "inworld") {
      const voices = await this.fetchInworldVoices(request.signal);
      routes.push({
        route: "inworld",
        models: createInworldModels(),
        ...(voices.entries.length === 0 ? {} : { voices: voices.entries }),
        ...(voices.warning === undefined ? {} : { warnings: [voices.warning] }),
      });
    }

    return { provider: "9router", routes };
  }

  async synthesize(
    request: NineRouterProviderTextToSpeechRequest,
  ): Promise<NineRouterTextToSpeechResult> {
    const startedAt = performance.now();
    const credential = this.config.apiKey?.trim();

    if (!credential) {
      throw new Error("9Router API key is not configured");
    }

    const model = validateNineRouterTextToSpeechModel(request.model);
    const text = validateText(request.text, model);

    if (request.format !== "mp3") {
      throw new TypeError("9Router text-to-speech supports only MP3 output");
    }

    if (request.speed !== undefined) {
      throw new TypeError(
        "9Router text-to-speech does not support speed control",
      );
    }

    const baseUrl = normalizeNineRouterBaseUrl(this.config.baseUrl);
    const url = `${baseUrl}/audio/speech`;
    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credential}`,
            "Content-Type": "application/json",
            "User-Agent": "Blip/1.0",
          },
          body: JSON.stringify({ model, input: text }),
          signal: request.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (request.signal?.aborted) {
        throw new Error("9Router text-to-speech request was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("9Router text-to-speech request timed out");
      }

      throw new Error("9Router text-to-speech request failed");
    }

    if (!response.ok) {
      throw createNineRouterStatusError(response.status);
    }

    const contentType = normalizeContentType(
      response.headers.get("content-type"),
    );

    if (!contentType || !acceptedMp3ContentTypes.has(contentType)) {
      throw new Error(
        "9Router text-to-speech returned an unexpected content type",
      );
    }

    const bytes = new Uint8Array(await response.arrayBuffer());

    if (bytes.byteLength === 0) {
      throw new Error("9Router text-to-speech returned empty audio");
    }

    return {
      provider: "9router",
      model,
      format: "mp3",
      contentType,
      audio: new Blob([bytes], { type: contentType }),
      characterCount: Array.from(text).length,
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  private async fetchEdgeModels(
    signal?: AbortSignal,
  ): Promise<TextToSpeechModelCatalogEntry[]> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        edgeVoiceCatalogUrl,
        {
          headers: { "User-Agent": "Blip/1.0" },
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (signal?.aborted) {
        throw new Error("9Router Edge TTS model listing was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("9Router Edge TTS model listing timed out");
      }

      throw new Error("9Router Edge TTS model listing failed");
    }

    if (!response.ok) {
      throw new Error(
        `9Router Edge TTS model listing failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("9Router Edge TTS model listing returned invalid JSON");
    }

    return readEdgeModels(payload);
  }

  private async fetchInworldVoices(signal?: AbortSignal): Promise<{
    entries: TextToSpeechVoiceCatalogEntry[];
    warning?: string;
  }> {
    const credential = this.config.apiKey?.trim();

    if (!credential) {
      return {
        entries: [],
        warning:
          "Inworld voice catalog unavailable because the 9Router API key is not configured",
      };
    }

    const baseUrl = normalizeNineRouterBaseUrl(this.config.baseUrl);
    const url = `${baseUrl}/audio/voices?provider=inworld`;
    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          headers: {
            Authorization: `Bearer ${credential}`,
            "User-Agent": "Blip/1.0",
          },
          signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (signal?.aborted) {
        throw new Error("9Router Inworld voice listing was cancelled");
      }

      if (error instanceof Error && error.name === "TimeoutError") {
        return {
          entries: [],
          warning: "Inworld voice catalog request timed out",
        };
      }

      return {
        entries: [],
        warning: "Inworld voice catalog is unavailable from 9Router",
      };
    }

    if (!response.ok) {
      return {
        entries: [],
        warning: `Inworld voice catalog is unavailable from 9Router (status ${response.status})`,
      };
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      return {
        entries: [],
        warning: "Inworld voice catalog returned invalid JSON",
      };
    }

    const entries = readInworldVoices(payload);

    return entries.length === 0
      ? {
          entries,
          warning: "Inworld voice catalog returned no voices",
        }
      : { entries };
  }
}

function validateNineRouterModelListRoute(
  value: string | undefined,
): NineRouterTextToSpeechRoute | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();

  if (
    !(nineRouterTextToSpeechRoutes as readonly string[]).includes(normalized)
  ) {
    throw new TypeError(
      `9Router model-list route must be one of: ${nineRouterTextToSpeechRoutes.join(", ")}`,
    );
  }

  return normalized as NineRouterTextToSpeechRoute;
}

function readEdgeModels(payload: unknown): TextToSpeechModelCatalogEntry[] {
  if (!Array.isArray(payload)) {
    throw new Error(
      "9Router Edge TTS model listing returned an invalid response",
    );
  }

  const models: TextToSpeechModelCatalogEntry[] = [];

  for (const entry of payload) {
    if (!isRecord(entry)) {
      continue;
    }

    const voiceId = entry.ShortName;
    const locale = entry.Locale;

    if (typeof voiceId !== "string" || typeof locale !== "string") {
      continue;
    }

    let model: string;

    try {
      model = validateNineRouterTextToSpeechModel(`edge-tts/${voiceId}`);
    } catch {
      continue;
    }

    const language = locale.split("-", 1)[0] ?? locale;
    const voice = voiceId.replace(`${locale}-`, "").replace(/Neural$/, "");
    const gender =
      typeof entry.Gender === "string" ? entry.Gender.toLowerCase() : undefined;

    models.push({
      model,
      source: "dynamic",
      name: voice,
      family: "Edge TTS",
      languages: [language],
      languageNames: [readLanguageName(language)],
      locale,
      voice,
      ...(gender === undefined ? {} : { gender }),
    });
  }

  if (models.length === 0) {
    throw new Error("9Router Edge TTS model listing returned no voices");
  }

  return models.sort((left, right) => left.model.localeCompare(right.model));
}

function createGoogleModels(): TextToSpeechModelCatalogEntry[] {
  return nineRouterGoogleTextToSpeechLanguages.map((language) => ({
    model: `google-tts/${language}`,
    source: "built-in",
    name: readLanguageName(language),
    family: "Google TTS",
    languages: [language],
    languageNames: [readLanguageName(language)],
  }));
}

function createInworldModels(): TextToSpeechModelCatalogEntry[] {
  return knownNineRouterInworldTextToSpeechModels.map((model) => ({
    model,
    source: "built-in",
    name: model,
    family: "Inworld",
    languages: [],
    languageNames: [],
  }));
}

function readInworldVoices(payload: unknown): TextToSpeechVoiceCatalogEntry[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    return [];
  }

  const voices: TextToSpeechVoiceCatalogEntry[] = [];

  for (const entry of payload.data) {
    if (!isRecord(entry) || typeof entry.id !== "string") {
      continue;
    }

    const language = typeof entry.lang === "string" ? entry.lang : "";
    const name = typeof entry.name === "string" ? entry.name : entry.id;
    const gender =
      typeof entry.gender === "string" && entry.gender
        ? entry.gender.toLowerCase()
        : undefined;

    voices.push({
      voice: entry.id,
      source: "dynamic",
      name,
      languages: language ? [language] : [],
      languageNames: language ? [readLanguageName(language)] : [],
      ...(gender === undefined ? {} : { gender }),
    });
  }

  return voices.sort((left, right) => left.voice.localeCompare(right.voice));
}

function validateText(value: string, model: string): string {
  if (typeof value !== "string") {
    throw new TypeError("text-to-speech text must be a string");
  }

  const text = value.trim();

  if (!text) {
    throw new TypeError("text-to-speech text must not be empty");
  }

  const route = readNineRouterTextToSpeechRoute(model);
  const maximumCharacters =
    route === "google-tts"
      ? nineRouterGoogleTextToSpeechMaximumCharacters
      : route === "edge-tts"
        ? nineRouterEdgeTextToSpeechMaximumCharacters
        : nineRouterInworldTextToSpeechMaximumCharacters;

  if (Array.from(text).length > maximumCharacters) {
    throw new TypeError(
      `9Router ${formatRouteName(route)} text-to-speech text must not exceed ${maximumCharacters} characters`,
    );
  }

  return text;
}

function formatRouteName(route: string): string {
  if (route === "edge-tts") {
    return "Edge TTS";
  }

  if (route === "google-tts") {
    return "Google TTS";
  }

  return "Inworld";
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeContentType(value: string | null): string | undefined {
  return value?.split(";", 1)[0]?.trim().toLowerCase() || undefined;
}

function createNineRouterStatusError(status: number): Error {
  if (status === 400 || status === 422) {
    return new Error("9Router rejected the text-to-speech request");
  }

  if (status === 401) {
    return new Error("9Router API key is invalid or unauthorized");
  }

  if (status === 403) {
    return new Error("9Router request was forbidden or blocked by the gateway");
  }

  if (status === 413) {
    return new Error("9Router text-to-speech input is too large");
  }

  if (status === 429) {
    return new Error("9Router text-to-speech was rate limited");
  }

  if (status >= 500) {
    return new Error("9Router text-to-speech service is unavailable");
  }

  return new Error(`9Router text-to-speech failed with status ${status}`);
}
