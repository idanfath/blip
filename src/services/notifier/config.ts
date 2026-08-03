export type DiscordWebhookConfig = {
  webhookUrl?: string;
  timeoutMs: number;
};

export type TelegramBotConfig = {
  botToken?: string;
  chatId?: string;
  timeoutMs: number;
};

export const defaultDiscordWebhookConfig: DiscordWebhookConfig = {
  timeoutMs: 10_000,
};

export const defaultTelegramBotConfig: TelegramBotConfig = {
  timeoutMs: 10_000,
};
