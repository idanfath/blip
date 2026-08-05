export const speechToTextProviders = ["groq", "9router"] as const;
export type SpeechToTextProvider = (typeof speechToTextProviders)[number];

export const groqSpeechToTextModels = [
  "whisper-large-v3-turbo",
  "whisper-large-v3",
] as const;
export type GroqSpeechToTextModel =
  (typeof groqSpeechToTextModels)[number];
export type NineRouterSpeechToTextModel = string;

export const speechTimestampGranularities = ["segment", "word"] as const;
export type SpeechTimestampGranularity =
  (typeof speechTimestampGranularities)[number];

export const speechAudioExtensions = [
  ".flac",
  ".mp3",
  ".mpga",
  ".m4a",
  ".ogg",
  ".wav",
] as const;

export type SpeechAudioInput = {
  content: Blob;
  fileName: string;
};

export type BaseSpeechTranscriptionRequest = {
  audio: SpeechAudioInput;
  language?: string;
  timestamps?: readonly SpeechTimestampGranularity[];
  signal?: AbortSignal;
};

export type AutomaticSpeechTranscriptionRequest =
  BaseSpeechTranscriptionRequest & {
    provider?: undefined;
    model?: never;
  };

export type GroqSpeechTranscriptionRequest =
  BaseSpeechTranscriptionRequest & {
    provider: "groq";
    model?: GroqSpeechToTextModel;
  };

export type NineRouterSpeechTranscriptionRequest =
  BaseSpeechTranscriptionRequest & {
    provider: "9router";
    model?: NineRouterSpeechToTextModel;
  };

export type SpeechTranscriptionRequest =
  | AutomaticSpeechTranscriptionRequest
  | GroqSpeechTranscriptionRequest
  | NineRouterSpeechTranscriptionRequest;

export type ProviderSpeechTranscriptionRequest =
  BaseSpeechTranscriptionRequest;

export type GroqProviderSpeechTranscriptionRequest =
  ProviderSpeechTranscriptionRequest & {
    model: GroqSpeechToTextModel;
  };

export type NineRouterProviderSpeechTranscriptionRequest =
  ProviderSpeechTranscriptionRequest & {
    model: NineRouterSpeechToTextModel;
  };

export type SpeechTranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
};

export type SpeechTranscriptWord = {
  startMs: number;
  endMs: number;
  text: string;
};

export type SpeechTranscriptionResultBase = {
  text: string;
  language?: string;
  segments?: SpeechTranscriptSegment[];
  words?: SpeechTranscriptWord[];
  audioDurationMs?: number;
  durationMs: number;
};

export type GroqSpeechTranscriptionResult =
  SpeechTranscriptionResultBase & {
    provider: "groq";
    model: GroqSpeechToTextModel;
  };

export type NineRouterSpeechTranscriptionResult =
  SpeechTranscriptionResultBase & {
    provider: "9router";
    model: NineRouterSpeechToTextModel;
  };

export type SpeechTranscriptionResult =
  | GroqSpeechTranscriptionResult
  | NineRouterSpeechTranscriptionResult;
