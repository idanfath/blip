import { describe, expect, test } from "bun:test";

import { createAppConfig } from "@src/config/index.ts";

describe("createAppConfig", () => {
  test("loads the yt-dlp cookies file from the environment", () => {
    const config = createAppConfig({
      BLIP_YTDLP_COOKIES_FILE: " storage/private/session.txt ",
    });

    expect(config.mediaDownloader.ytDlp.cookiesFile).toBe(
      "storage/private/session.txt",
    );
  });

  test("loads Instaloader session configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_INSTALOADER_BINARY: " python-instaloader ",
      BLIP_INSTALOADER_USERNAME: " person ",
      BLIP_INSTALOADER_SESSION_FILE: " storage/private/instagram.session ",
      BLIP_INSTALOADER_TIMEOUT_MS: "45000",
    });

    expect(config.mediaDownloader.instaloader).toMatchObject({
      binary: "python-instaloader",
      username: "person",
      sessionFile: "storage/private/instagram.session",
      timeoutMs: 45000,
    });
  });

  test("loads Discord webhook configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_DISCORD_WEBHOOK_URL: " https://discord.com/api/webhooks/id/token ",
      BLIP_DISCORD_TIMEOUT_MS: "5000",
    });

    expect(config.notifier.discord).toEqual({
      webhookUrl: "https://discord.com/api/webhooks/id/token",
      timeoutMs: 5000,
    });
  });

  test("loads Telegram bot configuration from the environment", () => {
    const config = createAppConfig({
      BLIP_TELEGRAM_BOT_TOKEN: " test-credential ",
      BLIP_TELEGRAM_CHAT_ID: " 456 ",
      BLIP_TELEGRAM_TIMEOUT_MS: "7000",
    });

    expect(config.notifier.telegram).toEqual({
      botToken: "test-credential",
      chatId: "456",
      timeoutMs: 7000,
    });
  });
});
