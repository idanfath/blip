import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import {
  validateDeepgramTextToSpeechModel,
  type DeepgramTextToSpeechConfig,
} from "../config.ts";
import type {
  DeepgramProviderTextToSpeechRequest,
  DeepgramTextToSpeechResult,
  TextToSpeechFormat,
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

function validateSpeed(value: number | undefined, model: string): number | undefined {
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
