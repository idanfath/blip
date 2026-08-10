export const textToSpeechProviders = ["deepgram", "9router"] as const;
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
export type NineRouterTextToSpeechModel = string;

export type TextToSpeechModelSource = "dynamic" | "built-in";

export type TextToSpeechModelCatalogEntry = {
  model: string;
  source: TextToSpeechModelSource;
  name?: string;
  family?: string;
  languages: string[];
  languageNames: string[];
  locale?: string;
  voice?: string;
  gender?: string;
};

export type TextToSpeechVoiceCatalogEntry = {
  voice: string;
  source: TextToSpeechModelSource;
  name: string;
  languages: string[];
  languageNames: string[];
  gender?: string;
};

export type TextToSpeechRouteCatalog = {
  route: string;
  models: TextToSpeechModelCatalogEntry[];
  voices?: TextToSpeechVoiceCatalogEntry[];
  warnings?: string[];
};

export type TextToSpeechModelCatalog = {
  provider: TextToSpeechProvider;
  routes: TextToSpeechRouteCatalog[];
};

export type ListTextToSpeechModelsRequest = {
  provider: TextToSpeechProvider;
  route?: string;
  language?: string;
  fresh?: boolean;
  signal?: AbortSignal;
};

export type ProviderTextToSpeechModelListRequest = {
  route?: string;
  signal?: AbortSignal;
};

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

export type NineRouterTextToSpeechRequest = BaseTextToSpeechRequest & {
  provider: "9router";
  model?: NineRouterTextToSpeechModel;
};

export type TextToSpeechRequest =
  | AutomaticTextToSpeechRequest
  | DeepgramTextToSpeechRequest
  | NineRouterTextToSpeechRequest;

export type DeepgramProviderTextToSpeechRequest = {
  text: string;
  model: DeepgramTextToSpeechModel;
  format: TextToSpeechFormat;
  speed?: number;
  signal?: AbortSignal;
};

export type NineRouterProviderTextToSpeechRequest = {
  text: string;
  model: NineRouterTextToSpeechModel;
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

export type NineRouterTextToSpeechResult = TextToSpeechResultBase & {
  provider: "9router";
  model: NineRouterTextToSpeechModel;
};

export type TextToSpeechResult =
  | DeepgramTextToSpeechResult
  | NineRouterTextToSpeechResult;
