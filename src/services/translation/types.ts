export type TranslationRequest = {
  text: string;
  targetLanguage: string;
  sourceLanguage?: string;
  signal?: AbortSignal;
};

export type TranslationResult = {
  provider: "google-web";
  sourceText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
};
