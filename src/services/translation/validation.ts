export const MAX_TRANSLATION_CHARACTERS = 5_000;

const LANGUAGE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;

export function validateTranslationText(text: string): string {
  if (!text.trim()) {
    throw new TypeError("translation text must not be empty");
  }

  if (Array.from(text).length > MAX_TRANSLATION_CHARACTERS) {
    throw new TypeError(
      `translation text must not exceed ${MAX_TRANSLATION_CHARACTERS} characters`,
    );
  }

  return text;
}

export function normalizeTranslationLanguage(
  value: string,
  label: string,
  allowAuto: boolean,
): string {
  const normalized = value.trim().toLowerCase();

  if (normalized === "auto") {
    if (allowAuto) {
      return normalized;
    }

    throw new TypeError(`${label} must not be auto`);
  }

  if (!isTranslationLanguage(normalized)) {
    throw new TypeError(`${label} must be a valid language code`);
  }

  return normalized;
}

export function isTranslationLanguage(value: string): boolean {
  return LANGUAGE_PATTERN.test(value);
}
