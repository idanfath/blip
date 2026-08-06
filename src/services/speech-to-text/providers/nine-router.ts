import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";
import { createNineRouterClient } from "@src/shared/nine-router/client.ts";

import {
  readNineRouterSpeechToTextRoute,
  validateNineRouterSpeechToTextModel,
  type NineRouterSpeechToTextConfig,
} from "../config.ts";
import type {
  NineRouterProviderSpeechTranscriptionRequest,
  NineRouterSpeechTranscriptionResult,
} from "../types.ts";
import { validateProviderSpeechTranscriptionRequest } from "../validation.ts";
import { createNineRouterDeepgramTranscription } from "./nine-router/deepgram.ts";
import { createNineRouterGroqTranscription } from "./nine-router/groq.ts";
import {
  createSpeechTranscriptionFile,
  isOpenAICompatibleTimeout,
  readOpenAICompatibleStatus,
} from "./openai-compatible.ts";

export class NineRouterSpeechToTextProvider {
  constructor(
    readonly config: NineRouterSpeechToTextConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async transcribe(
    request: NineRouterProviderSpeechTranscriptionRequest,
  ): Promise<NineRouterSpeechTranscriptionResult> {
    const startedAt = performance.now();
    const credential = this.config.apiKey?.trim();

    if (!credential) {
      throw new Error("9Router API key is not configured");
    }

    const model = validateNineRouterSpeechToTextModel(request.model);
    const route = readNineRouterSpeechToTextRoute(model);
    const validated = validateProviderSpeechTranscriptionRequest(request);
    const language = validateNineRouterLanguage(validated.language);
    const file = createSpeechTranscriptionFile(validated.audio);
    const transcription =
      route === "groq"
        ? createNineRouterGroqTranscription({
            file,
            model,
            language,
            timestamps: validated.timestamps,
          })
        : createNineRouterDeepgramTranscription({
            file,
            model,
            language,
            timestamps: validated.timestamps,
          });
    const client = createNineRouterClient({
      apiKey: credential,
      baseUrl: this.config.baseUrl,
      fetchFn: this.fetchFn,
      timeoutMs: this.config.timeoutMs,
    });
    let response: Response;

    try {
      response = await client.audio.transcriptions
        .create(transcription.request, { signal: validated.signal })
        .asResponse();
    } catch (error) {
      throw createNineRouterRequestError(error);
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("9Router transcription returned invalid JSON");
    }

    return {
      provider: "9router",
      model,
      ...transcription.read(
        payload,
        Math.round(performance.now() - startedAt),
      ),
    };
  }
}

function validateNineRouterLanguage(
  value: string | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const normalized = value.toLowerCase();

  if (!/^[a-z]{2}$/.test(normalized)) {
    throw new TypeError(
      "9Router transcription language must be a two-letter ISO 639-1 code",
    );
  }

  return normalized;
}

function createNineRouterRequestError(error: unknown): Error {
  if (isOpenAICompatibleTimeout(error)) {
    return new Error("9Router transcription request timed out");
  }

  const status = readOpenAICompatibleStatus(error);
  return status === undefined
    ? new Error("9Router transcription request failed")
    : createNineRouterStatusError(status);
}

function createNineRouterStatusError(status: number): Error {
  if (status === 401) {
    return new Error("9Router API key is invalid or unauthorized");
  }

  if (status === 403) {
    return new Error("9Router request was forbidden or blocked by the gateway");
  }

  if (status === 413) {
    return new Error("9Router audio upload is too large");
  }

  if (status === 400 || status === 422) {
    return new Error("9Router rejected the transcription request");
  }

  if (status === 429) {
    return new Error("9Router transcription was rate limited");
  }

  if (status >= 500) {
    return new Error("9Router transcription service is unavailable");
  }

  return new Error(`9Router transcription failed with status ${status}`);
}
