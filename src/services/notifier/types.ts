export const notificationProviders = ["discord", "telegram"] as const;
export type NotificationProvider = (typeof notificationProviders)[number];

export const notificationProviderSelections = [
  "auto",
  ...notificationProviders,
] as const;
export type NotificationProviderSelection =
  (typeof notificationProviderSelections)[number];

export type NotificationRequest = {
  content: string;
  providers?: readonly NotificationProviderSelection[];
  signal?: AbortSignal;
};

export type DiscordNotificationRequest = {
  content: string;
  username?: string;
  avatarUrl?: string;
  signal?: AbortSignal;
};

export type TelegramNotificationRequest = {
  content: string;
  chatId?: string;
  signal?: AbortSignal;
};

export type NotificationDeliveryResult =
  | {
      provider: NotificationProvider;
      ok: true;
    }
  | {
      provider: NotificationProvider;
      ok: false;
      error: string;
    };

export type NotificationSendResult = {
  deliveries: NotificationDeliveryResult[];
};
