import { describe, expect, test } from "bun:test";

import {
  formatTranslationJson,
  parseTranslateCommand,
} from "@src/interfaces/cli/commands/translate.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseTranslateCommand", () => {
  test("parses translation options", () => {
    expect(
      parseTranslateCommand([
        "Selamat pagi",
        "--from",
        "ID",
        "--to",
        "EN",
        "--json",
      ]),
    ).toEqual({
      text: "Selamat pagi",
      sourceLanguage: "id",
      targetLanguage: "en",
      json: true,
    });
  });

  test("defaults source detection and text output", () => {
    expect(parseTranslateCommand(["Hello", "--to", "id"])).toEqual({
      text: "Hello",
      sourceLanguage: undefined,
      targetLanguage: "id",
      json: false,
    });
  });

  test("rejects missing and invalid arguments", () => {
    expect(() => parseTranslateCommand([])).toThrow(CliUsageError);
    expect(() => parseTranslateCommand(["hello"])).toThrow("--to is required");
    expect(() => parseTranslateCommand(["hello", "--to", "auto"])).toThrow(
      "target language must not be auto",
    );
    expect(() =>
      parseTranslateCommand(["hello", "--to", "not_a_language"]),
    ).toThrow(CliUsageError);
  });
});

describe("formatTranslationJson", () => {
  test("prints the normalized result", () => {
    const result = {
      provider: "google-web" as const,
      sourceText: "Hello",
      translatedText: "Halo",
      sourceLanguage: "en",
      targetLanguage: "id",
    };

    expect(formatTranslationJson(result)).toBe(
      `${JSON.stringify(result, null, 2)}\n`,
    );
  });
});
