import { describe, expect, test } from "bun:test";

import {
  defaultGoogleWebTranslationConfig,
  GoogleWebTranslationProvider,
} from "@src/services/translation/index.ts";

describe("GoogleWebTranslationProvider", () => {
  test("requests one translation and joins every returned segment", async () => {
    let requestUrl: URL | undefined;
    const provider = new GoogleWebTranslationProvider(
      defaultGoogleWebTranslationConfig,
      async (input) => {
        requestUrl = new URL(input.toString());
        return Response.json([
          [
            ["Halo ", "Hello ", null, null, 10],
            ["dunia", "world", null, null, 10],
          ],
          null,
          "en",
        ]);
      },
    );

    const result = await provider.translate({
      text: "Hello world",
      targetLanguage: "ID",
    });

    if (!requestUrl) throw new Error("missing translation request");
    const url = requestUrl;

    expect(url.origin + url.pathname).toBe(
      "https://translate.googleapis.com/translate_a/single",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: "gtx",
      sl: "auto",
      tl: "id",
      dt: "t",
      q: "Hello world",
    });
    expect(result).toEqual({
      provider: "google-web",
      sourceText: "Hello world",
      translatedText: "Halo dunia",
      sourceLanguage: "en",
      targetLanguage: "id",
    });
  });

  test("validates text and language codes before fetching", async () => {
    let fetched = false;
    const provider = new GoogleWebTranslationProvider(
      defaultGoogleWebTranslationConfig,
      async () => {
        fetched = true;
        return Response.json([]);
      },
    );

    await expect(
      provider.translate({ text: " ", targetLanguage: "id" }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      provider.translate({ text: "hello", targetLanguage: "auto" }),
    ).rejects.toThrow("target language must not be auto");
    await expect(
      provider.translate({
        text: "hello",
        sourceLanguage: "not_a_language",
        targetLanguage: "id",
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await expect(
      provider.translate({ text: "x".repeat(5_001), targetLanguage: "id" }),
    ).rejects.toThrow("must not exceed 5000 characters");
    expect(fetched).toBe(false);
  });

  test("redacts transport failures and rejects invalid responses", async () => {
    const privateText = "private source text";
    const failing = new GoogleWebTranslationProvider(
      defaultGoogleWebTranslationConfig,
      async () => {
        throw new Error(privateText);
      },
    );

    try {
      await failing.translate({ text: privateText, targetLanguage: "id" });
      throw new Error("expected translation to fail");
    } catch (error) {
      expect((error as Error).message).toBe(
        "Google web translation request failed",
      );
      expect((error as Error).message).not.toContain(privateText);
    }

    const malformed = new GoogleWebTranslationProvider(
      defaultGoogleWebTranslationConfig,
      async () => Response.json([[null], null, "en"]),
    );

    await expect(
      malformed.translate({ text: "hello", targetLanguage: "id" }),
    ).rejects.toThrow("Google web translation returned an invalid response");
  });
});
