export const textToSpeechProviders = ["deepgram"] as const;
export type TextToSpeechProvider = (typeof textToSpeechProviders)[number];

export const textToSpeechFormats = [
  "mp3",
  "wav",
  "ogg",
  "flac",
  "aac",
] as const;
export type TextToSpeechFormat = (typeof textToSpeechFormats)[number];

export type DeepgramTextToSpeechModel = string;

export type BaseTextToSpeechRequest = {
  text: string;
  format?: TextToSpeechFormat;
  speed?: number;
  outputPath?: string;
  overwrite?: boolean;
  signal?: AbortSignal;
};

export type AutomaticTextToSpeechRequest = BaseTextToSpeechRequest & {
  provider?: undefined;
  model?: never;
};

export type DeepgramTextToSpeechRequest = BaseTextToSpeechRequest & {
  provider: "deepgram";
  model?: DeepgramTextToSpeechModel;
};

export type TextToSpeechRequest =
  | AutomaticTextToSpeechRequest
  | DeepgramTextToSpeechRequest;

export type DeepgramProviderTextToSpeechRequest = {
  text: string;
  model: DeepgramTextToSpeechModel;
  format: TextToSpeechFormat;
  speed?: number;
  signal?: AbortSignal;
};

export type TextToSpeechResultBase = {
  audio: Blob;
  format: TextToSpeechFormat;
  contentType: string;
  characterCount?: number;
  outputPath?: string;
  durationMs: number;
};

export type DeepgramTextToSpeechResult = TextToSpeechResultBase & {
  provider: "deepgram";
  model: DeepgramTextToSpeechModel;
};

export type TextToSpeechResult = DeepgramTextToSpeechResult;
