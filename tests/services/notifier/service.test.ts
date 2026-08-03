import { describe, expect, test } from "bun:test";

import {
  NotificationSendError,
  NotifierService,
} from "@src/services/notifier/index.ts";

describe("NotifierService", () => {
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
