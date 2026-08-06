import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { GoogleWebTranslationConfig } from "../config.ts";
import type { TranslationRequest, TranslationResult } from "../types.ts";
import {
  isTranslationLanguage,
  normalizeTranslationLanguage,
  validateTranslationText,
} from "../validation.ts";

const GOOGLE_WEB_TRANSLATION_URL =
  "https://translate.googleapis.com/translate_a/single";

export class GoogleWebTranslationProvider {
  constructor(
    readonly config: GoogleWebTranslationConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const text = validateTranslationText(request.text);
    const sourceLanguage = normalizeTranslationLanguage(
      request.sourceLanguage ?? "auto",
      "source language",
      true,
    );
    const targetLanguage = normalizeTranslationLanguage(
      request.targetLanguage,
      "target language",
      false,
    );
    const url = new URL(GOOGLE_WEB_TRANSLATION_URL);
    url.search = new URLSearchParams({
      client: "gtx",
      sl: sourceLanguage,
      tl: targetLanguage,
      dt: "t",
      q: text,
    }).toString();

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        { signal: request.signal },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Google web translation request timed out");
      }

      throw new Error("Google web translation request failed");
    }

    if (!response.ok) {
      throw new Error(
        `Google web translation failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Google web translation returned invalid JSON");
    }

    const parsed = readTranslation(payload);

    return {
      provider: "google-web",
      sourceText: text,
      translatedText: parsed.translatedText,
      sourceLanguage: parsed.sourceLanguage,
      targetLanguage,
    };
  }
}

function readTranslation(payload: unknown): {
  translatedText: string;
  sourceLanguage: string;
} {
  if (
    !Array.isArray(payload) ||
    !Array.isArray(payload[0]) ||
    typeof payload[2] !== "string"
  ) {
    throw new Error("Google web translation returned an invalid response");
  }

  const translatedSegments: string[] = [];

  for (const segment of payload[0]) {
    if (!Array.isArray(segment) || typeof segment[0] !== "string") {
      throw new Error("Google web translation returned an invalid response");
    }

    translatedSegments.push(segment[0]);
  }

  const translatedText = translatedSegments.join("");
  const sourceLanguage = payload[2].trim().toLowerCase();

  if (!translatedText || !isTranslationLanguage(sourceLanguage)) {
    throw new Error("Google web translation returned an invalid response");
  }

  return { translatedText, sourceLanguage };
}
