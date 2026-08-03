export type Environment = Record<string, string | undefined>;

export type ParsedEnvironment = {
  aria2cBinary?: string;
  aria2cTimeoutMs?: number;
  discordTimeoutMs?: number;
  discordWebhookUrl?: string;
  downloadDir?: string;
  instaloaderBinary?: string;
  instaloaderSessionFile?: string;
  instaloaderTimeoutMs?: number;
  instaloaderUsername?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramTimeoutMs?: number;
  ytDlpBinary?: string;
  ytDlpCookiesFile?: string;
  ytDlpTimeoutMs?: number;
};

export function readEnvironment(
  environment: Environment = Bun.env,
): ParsedEnvironment {
  return {
    aria2cBinary: readOptionalString(environment.BLIP_ARIA2C_BINARY),
    aria2cTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_ARIA2C_TIMEOUT_MS,
      "BLIP_ARIA2C_TIMEOUT_MS",
    ),
    discordTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_DISCORD_TIMEOUT_MS,
      "BLIP_DISCORD_TIMEOUT_MS",
    ),
    discordWebhookUrl: readOptionalString(
      environment.BLIP_DISCORD_WEBHOOK_URL,
    ),
    downloadDir: readOptionalString(environment.BLIP_DOWNLOAD_DIR),
    instaloaderBinary: readOptionalString(
      environment.BLIP_INSTALOADER_BINARY,
    ),
    instaloaderSessionFile: readOptionalString(
      environment.BLIP_INSTALOADER_SESSION_FILE,
    ),
    instaloaderTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_INSTALOADER_TIMEOUT_MS,
      "BLIP_INSTALOADER_TIMEOUT_MS",
    ),
    instaloaderUsername: readOptionalString(
      environment.BLIP_INSTALOADER_USERNAME,
    ),
    telegramBotToken: readOptionalString(
      environment.BLIP_TELEGRAM_BOT_TOKEN,
    ),
    telegramChatId: readOptionalString(environment.BLIP_TELEGRAM_CHAT_ID),
    telegramTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_TELEGRAM_TIMEOUT_MS,
      "BLIP_TELEGRAM_TIMEOUT_MS",
    ),
    ytDlpBinary: readOptionalString(environment.BLIP_YTDLP_BINARY),
    ytDlpCookiesFile: readOptionalString(
      environment.BLIP_YTDLP_COOKIES_FILE,
    ),
    ytDlpTimeoutMs: readOptionalPositiveInteger(
      environment.BLIP_YTDLP_TIMEOUT_MS,
      "BLIP_YTDLP_TIMEOUT_MS",
    ),
  };
}

function readOptionalString(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

function readOptionalPositiveInteger(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}
