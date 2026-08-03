export type NotificationProvider = "discord" | "telegram";
export type NotificationProviderSelection = "auto" | NotificationProvider;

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
