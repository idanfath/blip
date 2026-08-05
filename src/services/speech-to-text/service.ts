import type { GroqSpeechToTextProvider } from "./providers/groq.ts";
import type {
  GroqSpeechToTextModel,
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

export class SpeechToTextService {
  constructor(
    readonly groq: GroqCapability,
    readonly defaultProvider?: SpeechToTextProvider,
  ) {}

  async transcribe(
    request: SpeechTranscriptionRequest,
  ): Promise<SpeechTranscriptionResult> {
    const runtimeModel = (request as { model?: unknown }).model;

    if (runtimeModel !== undefined && request.provider !== "groq") {
      throw new TypeError(
        "speech-to-text model selection requires provider groq",
      );
    }

    const provider = selectSpeechToTextProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.groq.config.apiKey?.trim()),
    );
    const timestamps = validateSpeechTimestampGranularities(request.timestamps);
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
}

export function selectSpeechToTextProvider(
  requested: SpeechToTextProvider | undefined,
  defaultProvider: SpeechToTextProvider | undefined,
  groqConfigured: boolean,
): SpeechToTextProvider {
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!groqConfigured) {
      throw new Error(`speech-to-text provider is not configured: ${selected}`);
    }

    return selected;
  }

  if (groqConfigured) {
    return "groq";
  }

  throw new Error("no speech-to-text providers are configured");
}

function enforceSpeechTranscriptionResult(
  result: SpeechTranscriptionResult,
  provider: SpeechToTextProvider,
  model: GroqSpeechToTextModel,
  timestamps: readonly SpeechTimestampGranularity[],
): void {
  if (result.provider !== provider || result.model !== model) {
    throw new Error("speech-to-text provider returned an inconsistent result");
  }

  if (timestamps.includes("segment") && result.segments === undefined) {
    throw new Error("Groq transcription did not return requested segments");
  }

  if (timestamps.includes("word") && result.words === undefined) {
    throw new Error("Groq transcription did not return requested words");
  }
}
