import {
  validateNineRouterSpeechToTextModel,
} from "./config.ts";
import type { GroqSpeechToTextProvider } from "./providers/groq.ts";
import type { NineRouterSpeechToTextProvider } from "./providers/nine-router.ts";
import type {
  SpeechToTextProvider,
  SpeechTranscriptionRequest,
  SpeechTranscriptionResult,
  SpeechTimestampGranularity,
} from "./types.ts";
import { validateSpeechTimestampGranularities } from "./validation.ts";

type GroqCapability = Pick<
  GroqSpeechToTextProvider,
  "config" | "transcribe"
>;

type NineRouterCapability = Pick<
  NineRouterSpeechToTextProvider,
  "config" | "transcribe"
>;

export class SpeechToTextService {
  constructor(
    readonly groq: GroqCapability,
    readonly nineRouter: NineRouterCapability,
    readonly defaultProvider?: SpeechToTextProvider,
  ) {}

  async transcribe(
    request: SpeechTranscriptionRequest,
  ): Promise<SpeechTranscriptionResult> {
    const runtimeModel = (request as { model?: unknown }).model;

    if (runtimeModel !== undefined && request.provider === undefined) {
      throw new TypeError(
        "speech-to-text model selection requires an explicit provider",
      );
    }

    const timestamps = validateSpeechTimestampGranularities(request.timestamps);
    const nineRouterModel =
      request.provider === "9router"
        ? request.model ?? this.nineRouter.config.defaultModel
        : this.nineRouter.config.defaultModel;
    const selectedProvider = request.provider ?? this.defaultProvider;
    const provider = selectSpeechToTextProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.groq.config.apiKey?.trim()),
      Boolean(
        this.nineRouter.config.apiKey?.trim() &&
          (selectedProvider === "9router" || nineRouterModel?.trim()),
      ),
    );

    if (provider === "groq") {
      const model =
        request.provider === "groq" && request.model
          ? request.model
          : this.groq.config.defaultModel;
      const result = await this.groq.transcribe({
        audio: request.audio,
        language: request.language,
        timestamps,
        signal: request.signal,
        model,
      });

      enforceSpeechTranscriptionResult(result, provider, model, timestamps);
      return result;
    }

    if (nineRouterModel === undefined) {
      throw new Error(
        "9Router speech-to-text model is not configured; provide one explicitly or set BLIP_9ROUTER_STT_MODEL",
      );
    }

    const model = validateNineRouterSpeechToTextModel(nineRouterModel);
    const result = await this.nineRouter.transcribe({
      audio: request.audio,
      language: request.language,
      timestamps,
      signal: request.signal,
      model,
    });

    enforceSpeechTranscriptionResult(result, provider, model, timestamps);
    return result;
  }
}

export function selectSpeechToTextProvider(
  requested: SpeechToTextProvider | undefined,
  defaultProvider: SpeechToTextProvider | undefined,
  groqConfigured: boolean,
  nineRouterConfigured: boolean,
): SpeechToTextProvider {
  const selected = requested ?? defaultProvider;

  if (selected === "groq") {
    if (!groqConfigured) {
      throw new Error("speech-to-text provider is not configured: groq");
    }

    return selected;
  }

  if (selected === "9router") {
    if (!nineRouterConfigured) {
      throw new Error("speech-to-text provider is not configured: 9router");
    }

    return selected;
  }

  if (groqConfigured && nineRouterConfigured) {
    throw new Error(
      "multiple speech-to-text providers are configured; set BLIP_STT_PROVIDER or select one explicitly",
    );
  }

  if (groqConfigured) {
    return "groq";
  }

  if (nineRouterConfigured) {
    return "9router";
  }

  throw new Error("no speech-to-text providers are configured");
}

function enforceSpeechTranscriptionResult(
  result: SpeechTranscriptionResult,
  provider: SpeechToTextProvider,
  model: string,
  timestamps: readonly SpeechTimestampGranularity[],
): void {
  if (result.provider !== provider || result.model !== model) {
    throw new Error("speech-to-text provider returned an inconsistent result");
  }

  const providerLabel = provider === "groq" ? "Groq" : "9Router";

  if (timestamps.includes("segment") && result.segments === undefined) {
    throw new Error(
      `${providerLabel} transcription did not return requested segments`,
    );
  }

  if (timestamps.includes("word") && result.words === undefined) {
    throw new Error(
      `${providerLabel} transcription did not return requested words`,
    );
  }
}
