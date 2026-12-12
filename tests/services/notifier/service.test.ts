import { describe, expect, mock, test } from "bun:test";

import {
  NotificationSendError,
  NotifierService,
} from "@src/services/notifier/index.ts";

describe("NotifierService", () => {
  test("single sends forward only delivery options and allow a chat without a default", async () => {
    const discord = mock(async () => {});
    const telegram = mock(async () => {});
    const service = new NotifierService(
      {
        config: { webhookUrl: "https://discord.example", timeoutMs: 1000 },
        send: discord,
      },
      {
        config: { botToken: "test-credential", timeoutMs: 1000 },
        send: telegram,
      },
    );
    const signal = new AbortController().signal;
    const message = { content: "hello", signal };
    const avatarUrl = "https://example.com/avatar.png";

    expect(
      await service.send({
        provider: "telegram",
        ...message,
        chatId: "override",
      }),
    ).toEqual({
      deliveries: [{ provider: "telegram", ok: true }],
    });
    expect(telegram).toHaveBeenCalledWith({ ...message, chatId: "override" });
    expect(discord).not.toHaveBeenCalled();

    await service.send({
      provider: "discord",
      ...message,
      username: "Blip",
      avatarUrl,
    });
    expect(discord).toHaveBeenCalledWith({
      ...message,
      username: "Blip",
      avatarUrl,
    });
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  test("single provider errors propagate while provider lists retain preflight checks", async () => {
    const failure = new Error("Telegram bot token is not configured");
    const service = new NotifierService(
      { config: { timeoutMs: 1000 }, send: async () => {} },
      {
        config: { timeoutMs: 1000 },
        send: async () => {
          throw failure;
        },
      },
    );

    await expect(
      service.send({ provider: "telegram", content: "hello" }),
    ).rejects.toBe(failure);
    await expect(
      service.send({ providers: ["telegram"], content: "hello" }),
    ).rejects.toThrow("notification provider is not configured: telegram");
  });

  test("automatically sends to every configured provider", async () => {
    const calls: string[] = [];
    const service = new NotifierService(
      {
        config: { webhookUrl: "https://discord.example", timeoutMs: 1000 },
        send: async () => {
          calls.push("discord");
        },
      },
      {
        config: {
          botToken: "test-credential",
          chatId: "chat",
          timeoutMs: 1000,
        },
        send: async () => {
          calls.push("telegram");
        },
      },
    );

    const result = await service.send({ content: "hello" });

    expect(calls.sort()).toEqual(["discord", "telegram"]);
    expect(result.deliveries).toEqual([
      { provider: "discord", ok: true },
      { provider: "telegram", ok: true },
    ]);
  });

  test("automatic mode skips unconfigured providers", async () => {
    let telegramCalled = false;
    const service = new NotifierService(
      {
        config: { webhookUrl: "https://discord.example", timeoutMs: 1000 },
        send: async () => {},
      },
      {
        config: { timeoutMs: 1000 },
        send: async () => {
          telegramCalled = true;
        },
      },
    );

    const result = await service.send({ content: "hello" });

    expect(result.deliveries).toEqual([{ provider: "discord", ok: true }]);
    expect(telegramCalled).toBe(false);
  });

  test("rejects an explicitly selected unconfigured provider before sending", async () => {
    let discordCalled = false;
    const service = new NotifierService(
      {
        config: { webhookUrl: "https://discord.example", timeoutMs: 1000 },
        send: async () => {
          discordCalled = true;
        },
      },
      {
        config: { timeoutMs: 1000 },
        send: async () => {},
      },
    );

    await expect(
      service.send({
        content: "hello",
        providers: ["discord", "telegram"],
      }),
    ).rejects.toThrow("notification provider is not configured: telegram");
    expect(discordCalled).toBe(false);
  });

  test("attempts every provider and reports partial failure", async () => {
    let telegramCalled = false;
    const service = new NotifierService(
      {
        config: { webhookUrl: "https://discord.example", timeoutMs: 1000 },
        send: async () => {
          throw new Error("Discord failed");
        },
      },
      {
        config: {
          botToken: "test-credential",
          chatId: "chat",
          timeoutMs: 1000,
        },
        send: async () => {
          telegramCalled = true;
        },
      },
    );

    try {
      await service.send({ content: "hello" });
      throw new Error("expected send to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(NotificationSendError);
      expect((error as NotificationSendError).result.deliveries).toEqual([
        { provider: "discord", ok: false, error: "Discord failed" },
        { provider: "telegram", ok: true },
      ]);
      expect(telegramCalled).toBe(true);
    }
  });
});
