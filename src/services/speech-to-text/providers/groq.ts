import OpenAI from "openai";

import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";

import type { GroqSpeechToTextConfig } from "../config.ts";
import {
  groqSpeechToTextModels,
  type GroqProviderSpeechTranscriptionRequest,
  type GroqSpeechTranscriptionResult,
} from "../types.ts";
import { validateProviderSpeechTranscriptionRequest } from "../validation.ts";
import {
  createSpeechTranscriptionFile,
  isOpenAICompatibleTimeout,
  readOpenAICompatibleStatus,
  readOpenAICompatibleTranscription,
} from "./openai-compatible.ts";

const GROQ_OPENAI_BASE_URL = "https://api.groq.com/openai/v1";

export class GroqSpeechToTextProvider {
  constructor(
    readonly config: GroqSpeechToTextConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async transcribe(
    request: GroqProviderSpeechTranscriptionRequest,
  ): Promise<GroqSpeechTranscriptionResult> {
    const startedAt = performance.now();
    const credential = this.config.apiKey?.trim();

    if (!credential) {
      throw new Error("Groq API key is not configured");
    }

    if (
      !(groqSpeechToTextModels as readonly string[]).includes(request.model)
    ) {
      throw new TypeError(
        `unknown Groq speech-to-text model: ${request.model}`,
      );
    }

    const validated = validateProviderSpeechTranscriptionRequest(request);
    const language = validateGroqLanguage(validated.language);
    const client = new OpenAI({
      apiKey: credential,
      baseURL: GROQ_OPENAI_BASE_URL,
      fetch: this.fetchFn,
      logLevel: "off",
      maxRetries: 0,
      timeout: this.config.timeoutMs,
    });
    const file = createSpeechTranscriptionFile(validated.audio);
    let response: Response;

    try {
      response = await client.audio.transcriptions
        .create(
          {
            file,
            model: request.model,
            response_format: "verbose_json",
            ...(language ? { language } : {}),
            ...(validated.timestamps.length > 0
              ? { timestamp_granularities: [...validated.timestamps] }
              : {}),
          },
          { signal: validated.signal },
        )
        .asResponse();
    } catch (error) {
      throw createGroqRequestError(error);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("Groq transcription returned invalid JSON");
    }

    return {
      provider: "groq",
      model: request.model,
      ...readOpenAICompatibleTranscription(payload, {
        providerLabel: "Groq",
        timestamps: validated.timestamps,
        durationMs: Math.round(performance.now() - startedAt),
      }),
    };
  }
}

function validateGroqLanguage(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new TypeError(
      "Groq transcription language must be a two-letter ISO 639-1 code",
    );
  }

  return normalized;
}

function createGroqRequestError(error: unknown): Error {
  if (isOpenAICompatibleTimeout(error)) {
    return new Error("Groq transcription request timed out");
  }

  const status = readOpenAICompatibleStatus(error);
  return status === undefined
    ? new Error("Groq transcription request failed")
    : createGroqStatusError(status);
}

function createGroqStatusError(status: number): Error {
  if (status === 401 || status === 403) {
    return new Error("Groq API key is invalid or unauthorized");
  }

  if (status === 413) {
    return new Error("Groq audio upload is too large");
  }

  if (status === 400 || status === 422) {
    return new Error("Groq rejected the transcription request");
  }

  if (status === 429) {
    return new Error("Groq transcription was rate limited");
  }

  if (status >= 500) {
    return new Error("Groq transcription service is unavailable");
  }

  return new Error(`Groq transcription failed with status ${status}`);
}
