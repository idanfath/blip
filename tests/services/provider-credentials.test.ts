import { describe, expect, test } from "bun:test";

import {
  defaultExaFetchConfig,
  defaultTavilyFetchConfig,
  ExaFetchProvider,
  TavilyFetchProvider,
} from "@src/services/fetch/index.ts";
import {
  defaultRemoveBgConfig,
  RemoveBgProvider,
} from "@src/services/media-processor/index.ts";
import {
  defaultDiscordWebhookConfig,
  defaultTelegramBotConfig,
  DiscordWebhookProvider,
  NotifierService,
  TelegramBotProvider,
} from "@src/services/notifier/index.ts";
import { LlamaParseProvider } from "@src/services/parser/index.ts";
import {
  defaultExaConfig,
  defaultSerperConfig,
  defaultTavilyConfig,
  ExaProvider,
  SerperProvider,
  TavilyProvider,
} from "@src/services/search/index.ts";

describe("provider credentials", () => {
  test("rejects whitespace before transport", async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls++;
      throw new Error("unexpected transport");
    };
    const blank = " \t\n ";
    const search = { query: "hello" };
    const page = { url: "https://example.com" };
    const cases = [
      [
        () =>
          new ExaProvider(
            { ...defaultExaConfig, apiKey: blank },
            fetchFn,
          ).search(search),
        "Exa API key is not configured",
      ],
      [
        () =>
          new SerperProvider(
            { ...defaultSerperConfig, apiKey: blank },
            fetchFn,
          ).search(search),
        "Serper API key is not configured",
      ],
      [
        () =>
          new TavilyProvider(
            { ...defaultTavilyConfig, apiKey: blank },
            fetchFn,
          ).search(search),
        "Tavily API key is not configured",
      ],
      [
        () =>
          new ExaFetchProvider(
            { ...defaultExaFetchConfig, apiKey: blank },
            fetchFn,
          ).fetch(page),
        "Exa API key is not configured",
      ],
      [
        () =>
          new TavilyFetchProvider(
            { ...defaultTavilyFetchConfig, apiKey: blank },
            fetchFn,
          ).fetch(page),
        "Tavily API key is not configured",
      ],
      [
        () =>
          new RemoveBgProvider(
            { ...defaultRemoveBgConfig, apiKey: blank },
            { fetch: fetchFn },
          ).removeBackground({ inputPath: "missing.png" }),
        "remove.bg API key is not configured",
      ],
      [
        () =>
          new LlamaParseProvider({ apiKey: blank }, { fetchFn }).parse({
            inputPath: "missing.pdf",
          }),
        "Llama Cloud API key is not configured",
      ],
      [
        () =>
          new DiscordWebhookProvider(
            { ...defaultDiscordWebhookConfig, webhookUrl: blank },
            fetchFn,
          ).send({ content: "hello" }),
        "Discord webhook URL is not configured",
      ],
      [
        () =>
          new TelegramBotProvider(
            { ...defaultTelegramBotConfig, botToken: blank, chatId: "123" },
            fetchFn,
          ).send({ content: "hello" }),
        "Telegram bot token is not configured",
      ],
      [
        () =>
          new TelegramBotProvider(
            { ...defaultTelegramBotConfig, botToken: "token", chatId: blank },
            fetchFn,
          ).send({ content: "hello" }),
        "Telegram chat ID is not configured",
      ],
      [
        () =>
          new TelegramBotProvider(
            { ...defaultTelegramBotConfig, botToken: "token", chatId: "123" },
            fetchFn,
          ).send({ content: "hello", chatId: blank }),
        "Telegram chat ID is not configured",
      ],
    ] as const;
    for (const [run, message] of cases) {
      await expect(run()).rejects.toThrow(message);
    }
    expect(calls).toBe(0);
  });

  test("automatic notification selection ignores blank credentials", async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls++;
      throw new Error("unexpected transport");
    };
    const discord = new DiscordWebhookProvider(
      { ...defaultDiscordWebhookConfig, webhookUrl: "  " },
      fetchFn,
    );
    const telegram = new TelegramBotProvider(
      { ...defaultTelegramBotConfig, botToken: "token", chatId: "  " },
      fetchFn,
    );
    const notifier = new NotifierService(discord, telegram);
    await expect(notifier.send({ content: "hello" })).rejects.toThrow(
      "no notification providers are configured",
    );
    expect(calls).toBe(0);
  });
});
