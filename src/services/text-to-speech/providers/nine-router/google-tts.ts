export const nineRouterGoogleTextToSpeechMaximumCharacters = 200;

export const nineRouterGoogleTextToSpeechLanguages = [
  "af",
  "ar",
  "bg",
  "bn",
  "bs",
  "ca",
  "cs",
  "cy",
  "da",
  "de",
  "el",
  "en",
  "eo",
  "es",
  "et",
  "fi",
  "fr",
  "gu",
  "hi",
  "hr",
  "hu",
  "hy",
  "id",
  "is",
  "it",
  "ja",
  "jw",
  "km",
  "kn",
  "ko",
  "la",
  "lv",
  "mk",
  "ml",
  "mr",
  "my",
  "ne",
  "nl",
  "no",
  "pl",
  "pt",
  "ro",
  "ru",
  "si",
  "sk",
  "sq",
  "sr",
  "su",
  "sv",
  "sw",
  "ta",
  "te",
  "th",
  "tl",
  "tr",
  "uk",
  "ur",
  "vi",
  "zh-CN",
  "zh-TW",
] as const;

const languageByLowercase = new Map(
  nineRouterGoogleTextToSpeechLanguages.map((language) => [
    language.toLowerCase(),
    language,
  ]),
);

export function validateNineRouterGoogleTextToSpeechModel(
  value: string,
): string {
  const language = value.slice("google-tts/".length);
  const canonical = languageByLowercase.get(language.toLowerCase());

  if (!canonical) {
    throw new TypeError(
      `9Router Google TTS model must use google-tts/<language-code>; supported codes: ${nineRouterGoogleTextToSpeechLanguages.join(", ")}`,
    );
  }

  return `google-tts/${canonical}`;
}
