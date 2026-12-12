import { describe, expect, test } from "bun:test";

import { createAppConfig } from "@src/config/index.ts";
import {
  diagnoseCredentials,
  type CredentialDiagnostic,
} from "@src/interfaces/cli/commands/doctor.ts";

describe("diagnoseCredentials", () => {
  test("warns when optional integrations are not configured", () => {
    const diagnostics = diagnoseCredentials(createAppConfig({}));

    expect(diagnostics.map(({ name, status }) => ({ name, status }))).toEqual([
      { name: "image", status: "warning" },
      { name: "video", status: "warning" },
      { name: "background-removal", status: "warning" },
      { name: "fetch", status: "warning" },
      { name: "parser", status: "warning" },
      { name: "search", status: "warning" },
      { name: "news", status: "warning" },
      { name: "speech-to-text", status: "warning" },
      { name: "text-to-speech", status: "warning" },
      { name: "weather", status: "ok" },
      { name: "discord", status: "warning" },
      { name: "telegram", status: "warning" },
    ]);
    expect(findDiagnostic(diagnostics, "image")).toMatchObject({
      status: "warning",
      details: [
        "Bifrost key: missing",
        "Bifrost base URL: configured",
        "default model: vertex/gemini-3.1-flash-image",
        "output directory: configured",
      ],
      message: "Bifrost image generation is not configured",
    });
    expect(findDiagnostic(diagnostics, "video")).toMatchObject({
      status: "warning",
      details: [
        "Bifrost key: missing",
        "Bifrost base URL: configured",
        "default model: vertex/veo-3.1-fast",
        "output directory: configured",
      ],
      message: "Bifrost video generation is not configured",
    });
    expect(findDiagnostic(diagnostics, "news").details).toEqual([
      "default provider: not set",
      "GNews key: missing",
      "Currents key: missing",
      "NewsData key: missing",
    ]);
    expect(findDiagnostic(diagnostics, "speech-to-text").details).toEqual([
      "default provider: not set",
      "Groq key: missing",
      "Groq default model: whisper-large-v3-turbo",
      "9Router key: missing",
      "9Router base URL: configured",
      "9Router default model: not set",
    ]);
    expect(findDiagnostic(diagnostics, "text-to-speech")).toMatchObject({
      status: "warning",
      details: [
        "default provider: not set",
        "Deepgram key: missing",
        "Deepgram default model: aura-2-thalia-en",
        "9Router key: missing",
        "9Router base URL: configured",
        "9Router default model: not set",
        "default format: mp3",
        "output directory: .",
      ],
      message: "no text-to-speech provider is configured",
    });
  });

  test("validates Bifrost image generation configuration", () => {
    const configuredValue = "bifrost-diagnostic-fixture";
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_BIFROST_API_KEY: configuredValue,
        BLIP_VERTEX_IMAGE_MODEL: "vertex/gemini-3-pro-image",
      }),
    );
    const diagnostic = findDiagnostic(diagnostics, "image");

    expect(diagnostic).toMatchObject({
      status: "ok",
      details: [
        "Bifrost key: configured",
        "Bifrost base URL: configured",
        "default model: vertex/gemini-3-pro-image",
        "output directory: configured",
      ],
    });
    expect(JSON.stringify(diagnostic)).not.toContain(configuredValue);
  });

  test("validates Bifrost video generation configuration", () => {
    const configuredValue = "bifrost-video-diagnostic-fixture";
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_BIFROST_API_KEY: configuredValue,
        BLIP_VERTEX_VIDEO_MODEL: "vertex/veo-3.1-lite",
      }),
    );
    const diagnostic = findDiagnostic(diagnostics, "video");

    expect(diagnostic).toMatchObject({
      status: "ok",
      details: [
        "Bifrost key: configured",
        "Bifrost base URL: configured",
        "default model: vertex/veo-3.1-lite",
        "output directory: configured",
      ],
    });
    expect(JSON.stringify(diagnostic)).not.toContain(configuredValue);
  });

  test("validates remove.bg background removal configuration", () => {
    const missing = diagnoseCredentials(
      createAppConfig({ BLIP_BACKGROUND_REMOVAL_PROVIDER: "removebg" }),
    ).find(({ name }) => name === "background-removal");
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_BACKGROUND_REMOVAL_PROVIDER: "removebg",
        BLIP_REMOVEBG_API_KEY: "private-key",
      }),
    ).find(({ name }) => name === "background-removal");

    expect(missing).toMatchObject({
      status: "failed",
      message: "default remove.bg provider is missing its API key",
    });
    expect(configured).toMatchObject({ status: "ok" });
    expect(JSON.stringify(configured)).not.toContain("private-key");
  });

  test("validates Deepgram text-to-speech configuration", () => {
    const configuredValue = "deepgram-diagnostic-fixture";
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_DEEPGRAM_API_KEY: configuredValue,
        BLIP_DEEPGRAM_TTS_MODEL: "flux-haley-en",
        BLIP_TTS_OUTPUT_DIR: "storage/speech",
      }),
    );
    const diagnostic = findDiagnostic(diagnostics, "text-to-speech");

    expect(diagnostic).toMatchObject({
      status: "ok",
      details: [
        "default provider: not set",
        "Deepgram key: configured",
        "Deepgram default model: flux-haley-en",
        "9Router key: missing",
        "9Router base URL: configured",
        "9Router default model: not set",
        "default format: mp3",
        "output directory: storage/speech",
      ],
    });
    expect(JSON.stringify(diagnostic)).not.toContain(configuredValue);
  });

  test("validates 9router text-to-speech configuration", () => {
    const missingModel = diagnoseCredentials(
      createAppConfig({
        BLIP_TTS_PROVIDER: "9router",
        BLIP_9ROUTER_API_KEY: "r",
      }),
    );
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_TTS_PROVIDER: "9router",
        BLIP_9ROUTER_API_KEY: "r",
        BLIP_9ROUTER_TTS_MODEL: "google-tts/id",
      }),
    );

    expect(findDiagnostic(missingModel, "text-to-speech")).toMatchObject({
      status: "failed",
      message: "default text-to-speech provider is missing its model: 9router",
    });
    expect(findDiagnostic(configured, "text-to-speech")).toMatchObject({
      status: "ok",
      details: [
        "default provider: 9router",
        "Deepgram key: missing",
        "Deepgram default model: aura-2-thalia-en",
        "9Router key: configured",
        "9Router base URL: configured",
        "9Router default model: google-tts/id",
        "default format: mp3",
        "output directory: .",
      ],
    });
  });

  test("validates speech-to-text provider configuration", () => {
    const missing = diagnoseCredentials(
      createAppConfig({ BLIP_STT_PROVIDER: "groq" }),
    );
    const configuredValue = "speech-diagnostic-fixture-value";
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_STT_PROVIDER: "groq",
        BLIP_GROQ_API_KEY: configuredValue,
        BLIP_GROQ_STT_MODEL: "whisper-large-v3",
      }),
    );

    expect(findDiagnostic(missing, "speech-to-text")).toMatchObject({
      name: "speech-to-text",
      status: "failed",
      details: [
        "default provider: groq",
        "Groq key: missing",
        "Groq default model: whisper-large-v3-turbo",
        "9Router key: missing",
        "9Router base URL: configured",
        "9Router default model: not set",
      ],
      message: "default speech-to-text provider is missing its key: groq",
    });
    expect(findDiagnostic(configured, "speech-to-text")).toMatchObject({
      name: "speech-to-text",
      status: "ok",
      details: [
        "default provider: groq",
        "Groq key: configured",
        "Groq default model: whisper-large-v3",
        "9Router key: missing",
        "9Router base URL: configured",
        "9Router default model: not set",
      ],
    });
    expect(JSON.stringify(configured)).not.toContain(configuredValue);
  });

  test("validates complete and partial 9router speech-to-text configuration", () => {
    const missingModel = diagnoseCredentials(
      createAppConfig({
        BLIP_STT_PROVIDER: "9router",
        BLIP_9ROUTER_API_KEY: "r",
      }),
    );
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_STT_PROVIDER: "9router",
        BLIP_9ROUTER_API_KEY: "r",
        BLIP_9ROUTER_STT_MODEL: "groq/whisper-large-v3",
      }),
    );

    expect(findDiagnostic(missingModel, "speech-to-text")).toMatchObject({
      status: "failed",
      message: "default speech-to-text provider is missing its model: 9router",
    });
    expect(findDiagnostic(configured, "speech-to-text")).toMatchObject({
      status: "ok",
      details: [
        "default provider: 9router",
        "Groq key: missing",
        "Groq default model: whisper-large-v3-turbo",
        "9Router key: configured",
        "9Router base URL: configured",
        "9Router default model: groq/whisper-large-v3",
      ],
    });
  });

  test("allows a 9router key without a default model for explicit requests", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({ BLIP_9ROUTER_API_KEY: "r" }),
    );

    expect(findDiagnostic(diagnostics, "speech-to-text")).toMatchObject({
      status: "warning",
      message:
        "9router has no default speech-to-text model; select it with an explicit model",
    });
  });

  test("validates fetch provider configuration", () => {
    const missing = diagnoseCredentials(
      createAppConfig({ BLIP_FETCH_PROVIDER: "tavily" }),
    );
    const configuredValue = "tavily-fetch-diagnostic-fixture";
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_FETCH_PROVIDER: "tavily",
        BLIP_TAVILY_API_KEY: configuredValue,
        BLIP_EXA_API_KEY: "exa",
      }),
    );
    const ambiguous = diagnoseCredentials(
      createAppConfig({
        BLIP_EXA_API_KEY: "exa",
        BLIP_TAVILY_API_KEY: "tavily",
      }),
    );

    expect(findDiagnostic(missing, "fetch")).toMatchObject({
      name: "fetch",
      status: "failed",
      message: "default fetch provider is missing its key: tavily",
    });
    expect(findDiagnostic(configured, "fetch")).toMatchObject({
      name: "fetch",
      status: "ok",
      details: [
        "default provider: tavily",
        "Exa key: configured",
        "Tavily key: configured",
      ],
    });
    expect(findDiagnostic(ambiguous, "fetch")).toMatchObject({
      status: "warning",
      message:
        "multiple fetch providers are configured; set BLIP_FETCH_PROVIDER or use --provider",
    });
    expect(JSON.stringify(configured)).not.toContain(configuredValue);
  });

  test("validates parser provider configuration", () => {
    const missing = diagnoseCredentials(
      createAppConfig({ BLIP_PARSER_PROVIDER: "llamaparse" }),
    );
    const configuredValue = "llama-parser-diagnostic-fixture";
    const configured = diagnoseCredentials(
      createAppConfig({
        BLIP_PARSER_PROVIDER: "llamaparse",
        BLIP_LLAMA_CLOUD_API_KEY: configuredValue,
      }),
    );

    expect(findDiagnostic(missing, "parser")).toMatchObject({
      name: "parser",
      status: "failed",
      message: "default parser provider is missing its key: llamaparse",
    });
    expect(findDiagnostic(configured, "parser")).toMatchObject({
      name: "parser",
      status: "ok",
      details: [
        "default provider: llamaparse",
        "LlamaParse: configured",
        "PaddleOCR: missing",
        "MarkItDown: see executable diagnostic",
      ],
    });
    expect(JSON.stringify(configured)).not.toContain(configuredValue);
  });

  test("counts local MarkItDown when checking parser selection", () => {
    const local = createAppConfig({});
    const both = createAppConfig({ BLIP_LLAMA_CLOUD_API_KEY: "fixture" });
    const selected = createAppConfig({
      BLIP_PARSER_PROVIDER: "markitdown",
      BLIP_LLAMA_CLOUD_API_KEY: "fixture",
    });
    expect(
      findDiagnostic(diagnoseCredentials(local, true), "parser").status,
    ).toBe("ok");
    expect(
      findDiagnostic(diagnoseCredentials(both, true), "parser"),
    ).toMatchObject({
      status: "warning",
      message:
        "multiple parser providers are configured; set BLIP_PARSER_PROVIDER or use --provider",
    });
    expect(
      findDiagnostic(diagnoseCredentials(selected, true), "parser").status,
    ).toBe("ok");
    expect(
      findDiagnostic(diagnoseCredentials(selected, false), "parser").status,
    ).toBe("failed");
  });

  test("validates PaddleOCR and multi-remote parser configuration", () => {
    const missingPaddle = diagnoseCredentials(
      createAppConfig({ BLIP_PARSER_PROVIDER: "paddleocr" }),
    );
    const paddleToken = "paddleocr-diagnostic-secret-fixture";
    const configuredPaddle = diagnoseCredentials(
      createAppConfig({
        BLIP_PARSER_PROVIDER: "paddleocr",
        BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN: paddleToken,
      }),
    );
    const bothWithoutDefault = diagnoseCredentials(
      createAppConfig({
        BLIP_LLAMA_CLOUD_API_KEY: "llama-secret-fixture",
        BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN: paddleToken,
      }),
    );

    expect(findDiagnostic(missingPaddle, "parser")).toMatchObject({
      name: "parser",
      status: "failed",
      message: "default parser provider is missing its key: paddleocr",
    });
    expect(findDiagnostic(configuredPaddle, "parser")).toMatchObject({
      name: "parser",
      status: "ok",
      details: [
        "default provider: paddleocr",
        "LlamaParse: missing",
        "PaddleOCR: configured",
        "MarkItDown: see executable diagnostic",
      ],
    });
    expect(JSON.stringify(configuredPaddle)).not.toContain(paddleToken);
    expect(findDiagnostic(bothWithoutDefault, "parser")).toMatchObject({
      name: "parser",
      status: "warning",
      message:
        "multiple parser providers are configured; set BLIP_PARSER_PROVIDER or use --provider",
    });
    expect(JSON.stringify(bothWithoutDefault)).not.toContain(paddleToken);
  });

  test("fails when the default search provider is missing its key", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({ BLIP_SEARCH_PROVIDER: "serper" }),
    );

    expect(findDiagnostic(diagnostics, "search")).toMatchObject({
      name: "search",
      status: "failed",
      message: "default search provider is missing its key: serper",
    });
  });

  test("warns when several search providers are configured without a default", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_SERPER_API_KEY: "x",
        BLIP_TAVILY_API_KEY: "y",
        BLIP_EXA_API_KEY: "z",
      }),
    );

    expect(findDiagnostic(diagnostics, "search")).toMatchObject({
      name: "search",
      status: "warning",
      message:
        "multiple search providers are configured; set BLIP_SEARCH_PROVIDER or use --provider",
    });
  });

  test("accepts a configured search default and Discord webhook", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_SEARCH_PROVIDER: "exa",
        BLIP_EXA_API_KEY: "x",
        BLIP_DISCORD_WEBHOOK_URL: "https://example.com/hook",
      }),
    );

    expect(findDiagnostic(diagnostics, "search").status).toBe("ok");
    expect(findDiagnostic(diagnostics, "discord").status).toBe("ok");
  });

  test("fails when the default news provider is missing its key", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_NEWS_PROVIDER: "currents",
        BLIP_GNEWS_API_KEY: "g",
      }),
    );

    expect(findDiagnostic(diagnostics, "news")).toMatchObject({
      name: "news",
      status: "failed",
      message: "default news provider is missing its key: currents",
    });
  });

  test("warns when several news providers are configured without a default", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_CURRENTS_API_KEY: "c",
        BLIP_NEWSDATA_API_KEY: "n",
      }),
    );

    expect(findDiagnostic(diagnostics, "news")).toMatchObject({
      name: "news",
      status: "warning",
      message:
        "multiple news providers are configured; set BLIP_NEWS_PROVIDER or use --provider",
    });
  });

  test("accepts a sole configured news provider without exposing its value", () => {
    const configuredValue = "fixture-value";
    const diagnostics = diagnoseCredentials(
      createAppConfig({ BLIP_NEWSDATA_API_KEY: configuredValue }),
    );
    const diagnostic = findDiagnostic(diagnostics, "news");

    expect(diagnostic).toMatchObject({
      name: "news",
      status: "ok",
      details: [
        "default provider: not set",
        "GNews key: missing",
        "Currents key: missing",
        "NewsData key: configured",
      ],
    });
    expect(JSON.stringify(diagnostic)).not.toContain(configuredValue);
  });

  test("fails when WeatherAPI is selected without its key", () => {
    const diagnostics = diagnoseCredentials(
      createAppConfig({ BLIP_WEATHER_PROVIDER: "weatherapi" }),
    );

    expect(findDiagnostic(diagnostics, "weather")).toMatchObject({
      name: "weather",
      status: "failed",
      details: [
        "default provider: weatherapi",
        "Open-Meteo customer key: missing",
        "WeatherAPI key: missing",
      ],
      message: "default weather provider is missing its key: weatherapi",
    });
  });

  test("accepts credential-free Open-Meteo and configured WeatherAPI", () => {
    const openMeteo = diagnoseCredentials(createAppConfig({}));
    const weatherApi = diagnoseCredentials(
      createAppConfig({
        BLIP_WEATHER_PROVIDER: "weatherapi",
        BLIP_WEATHERAPI_API_KEY: "fixture-value",
      }),
    );

    expect(findDiagnostic(openMeteo, "weather")).toMatchObject({
      status: "ok",
      details: [
        "default provider: open-meteo",
        "Open-Meteo customer key: missing",
        "WeatherAPI key: missing",
      ],
    });
    expect(findDiagnostic(weatherApi, "weather")).toMatchObject({
      status: "ok",
      details: [
        "default provider: weatherapi",
        "Open-Meteo customer key: missing",
        "WeatherAPI key: configured",
      ],
    });
    expect(JSON.stringify(weatherApi)).not.toContain("fixture-value");
  });

  test("fails partial Telegram configuration and accepts a complete pair", () => {
    const tokenOnly = diagnoseCredentials(
      createAppConfig({ BLIP_TELEGRAM_BOT_TOKEN: "x" }),
    );
    const chatOnly = diagnoseCredentials(
      createAppConfig({ BLIP_TELEGRAM_CHAT_ID: "1" }),
    );
    const complete = diagnoseCredentials(
      createAppConfig({
        BLIP_TELEGRAM_BOT_TOKEN: "x",
        BLIP_TELEGRAM_CHAT_ID: "1",
      }),
    );

    expect(findDiagnostic(tokenOnly, "telegram")).toMatchObject({
      name: "telegram",
      status: "failed",
      details: ["bot token: configured", "chat ID: missing"],
    });
    expect(findDiagnostic(chatOnly, "telegram")).toMatchObject({
      name: "telegram",
      status: "failed",
      details: ["bot token: missing", "chat ID: configured"],
    });
    expect(findDiagnostic(complete, "telegram")).toMatchObject({
      name: "telegram",
      status: "ok",
      details: ["bot token: configured", "chat ID: configured"],
    });
  });

  test("never includes configured values in diagnostics", () => {
    const configuredValue = "diagnostic-fixture-value";
    const diagnostics = diagnoseCredentials(
      createAppConfig({
        BLIP_SERPER_API_KEY: configuredValue,
        BLIP_LLAMA_CLOUD_API_KEY: configuredValue,
        BLIP_BAIDU_AISTUDIO_ACCESS_TOKEN: configuredValue,
        BLIP_GNEWS_API_KEY: configuredValue,
        BLIP_CURRENTS_API_KEY: configuredValue,
        BLIP_NEWSDATA_API_KEY: configuredValue,
        BLIP_OPEN_METEO_API_KEY: configuredValue,
        BLIP_WEATHERAPI_API_KEY: configuredValue,
        BLIP_GROQ_API_KEY: configuredValue,
        BLIP_DEEPGRAM_API_KEY: configuredValue,
        ["BLIP_9ROUTER_API_KEY"]: configuredValue,
        BLIP_9ROUTER_STT_MODEL: "groq/whisper-large-v3",
        BLIP_DISCORD_WEBHOOK_URL: configuredValue,
        BLIP_TELEGRAM_BOT_TOKEN: configuredValue,
        BLIP_TELEGRAM_CHAT_ID: configuredValue,
      }),
    );

    expect(JSON.stringify(diagnostics)).not.toContain(configuredValue);
  });
});

function findDiagnostic(
  diagnostics: readonly CredentialDiagnostic[],
  name: CredentialDiagnostic["name"],
): CredentialDiagnostic {
  const diagnostic = diagnostics.find((value) => value.name === name);

  if (!diagnostic) {
    throw new Error(`missing diagnostic: ${name}`);
  }

  return diagnostic;
}
