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
});
