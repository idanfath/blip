import { describe, expect, test } from "bun:test";

import {
  defaultTelegramBotConfig,
  TelegramBotProvider,
} from "@src/services/notifier/index.ts";

describe("TelegramBotProvider", () => {
  test("posts a sendMessage payload", async () => {
    let invocation:
      | { input: string; method?: string; body?: string; contentType?: string }
      | undefined;
    const provider = new TelegramBotProvider(
      {
        ...defaultTelegramBotConfig,
        botToken: "test-credential",
        chatId: "456",
      },
      async (input, init) => {
        invocation = {
          input: input.toString(),
          method: init?.method,
          body: init?.body?.toString(),
          contentType: new Headers(init?.headers).get("content-type") ?? undefined,
        };
        return Response.json({ ok: true, result: {} });
      },
    );

    await provider.send({ content: "Download complete" });

    expect(invocation).toEqual({
      input: "https://api.telegram.org/bottest-credential/sendMessage",
      method: "POST",
      body: JSON.stringify({ chat_id: "456", text: "Download complete" }),
      contentType: "application/json",
    });
  });

  test("allows a request-level chat ID override", async () => {
    let body: string | undefined;
    const provider = new TelegramBotProvider(
      {
        ...defaultTelegramBotConfig,
        botToken: "test-credential",
      },
      async (_input, init) => {
        body = init?.body?.toString();
        return Response.json({ ok: true });
      },
    );

    await provider.send({ content: "hello", chatId: "override" });

    expect(body).toBe(
      JSON.stringify({ chat_id: "override", text: "hello" }),
    );
  });

  test("requires a configured bot token", async () => {
    const provider = new TelegramBotProvider(defaultTelegramBotConfig);

    await expect(
      provider.send({ content: "hello", chatId: "123" }),
    ).rejects.toThrow("Telegram bot token is not configured");
  });

  test("includes a sanitized Bot API error description", async () => {
    const credential = "test-credential";
    const provider = new TelegramBotProvider(
      {
        ...defaultTelegramBotConfig,
        botToken: credential,
        chatId: "456",
      },
      async () =>
        Response.json(
          {
            ok: false,
            description: `Bad Request: chat not found for ${credential}`,
          },
          { status: 400 },
        ),
    );

    try {
      await provider.send({ content: "hello" });
      throw new Error("expected send to fail");
    } catch (error) {
      expect((error as Error).message).toBe(
        "Telegram Bot API failed with status 400: Bad Request: chat not found for <bot-token>",
      );
      expect((error as Error).message).not.toContain(credential);
    }
  });

  test("rejects unsuccessful Bot API responses", async () => {
    const provider = new TelegramBotProvider(
      {
        ...defaultTelegramBotConfig,
        botToken: "test-credential",
        chatId: "456",
      },
      async () => Response.json({ ok: false, description: "rejected" }),
    );

    await expect(provider.send({ content: "hello" })).rejects.toThrow(
      "Telegram Bot API rejected the request",
    );
  });

  test("redacts transport failures", async () => {
    const credential = "test-credential";
    const provider = new TelegramBotProvider(
      {
        ...defaultTelegramBotConfig,
        botToken: credential,
        chatId: "456",
      },
      async () => {
        throw new Error(credential);
      },
    );

    try {
      await provider.send({ content: "hello" });
      throw new Error("expected send to fail");
    } catch (error) {
      expect((error as Error).message).toBe("Telegram Bot API request failed");
      expect((error as Error).message).not.toContain(credential);
    }
  });
});
