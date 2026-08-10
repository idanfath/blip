import { describe, expect, test } from "bun:test";

import {
  defaultDiscordWebhookConfig,
  DiscordWebhookProvider,
} from "@src/services/notifier/index.ts";

describe("DiscordWebhookProvider", () => {
  test("posts a Discord webhook payload", async () => {
    const webhookUrl = "https://discord.com/api/webhooks/id/token";
    let invocation:
      | { input: string; method?: string; body?: string; contentType?: string }
      | undefined;
    const provider = new DiscordWebhookProvider(
      {
        ...defaultDiscordWebhookConfig,
        webhookUrl,
      },
      async (input, init) => {
        invocation = {
          input: input.toString(),
          method: init?.method,
          body: init?.body?.toString(),
          contentType:
            new Headers(init?.headers).get("content-type") ?? undefined,
        };
        return new Response(null, { status: 204 });
      },
    );

    await provider.send({
      content: "Download complete",
      username: "Blip",
      avatarUrl: "https://example.com/avatar.png",
    });

    expect(invocation).toEqual({
      input: webhookUrl,
      method: "POST",
      body: JSON.stringify({
        content: "Download complete",
        username: "Blip",
        avatar_url: "https://example.com/avatar.png",
      }),
      contentType: "application/json",
    });
  });

  test("fails only when an unconfigured provider is used", async () => {
    let fetched = false;
    const provider = new DiscordWebhookProvider(
      defaultDiscordWebhookConfig,
      async () => {
        fetched = true;
        return new Response(null, { status: 204 });
      },
    );

    await expect(provider.send({ content: "hello" })).rejects.toThrow(
      "Discord webhook URL is not configured",
    );
    expect(fetched).toBe(false);
  });

  test("reports non-success status without exposing the webhook URL", async () => {
    const webhookUrl = "https://discord.com/api/webhooks/private/token";
    const provider = new DiscordWebhookProvider(
      { ...defaultDiscordWebhookConfig, webhookUrl },
      async () => new Response(null, { status: 429 }),
    );

    try {
      await provider.send({ content: "hello" });
      throw new Error("expected send to fail");
    } catch (error) {
      expect((error as Error).message).toBe(
        "Discord webhook failed with status 429",
      );
      expect((error as Error).message).not.toContain(webhookUrl);
    }
  });

  test("redacts transport failures", async () => {
    const webhookUrl = "https://discord.com/api/webhooks/private/token";
    const provider = new DiscordWebhookProvider(
      { ...defaultDiscordWebhookConfig, webhookUrl },
      async () => {
        throw new Error(webhookUrl);
      },
    );

    try {
      await provider.send({ content: "hello" });
      throw new Error("expected send to fail");
    } catch (error) {
      expect((error as Error).message).toBe("Discord webhook request failed");
      expect((error as Error).message).not.toContain(webhookUrl);
    }
  });
});
