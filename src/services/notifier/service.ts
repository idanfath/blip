import { NotificationSendError } from "./errors.ts";
import type { DiscordWebhookProvider } from "./providers/discord-webhook.ts";
import type { TelegramBotProvider } from "./providers/telegram-bot.ts";
import type {
  NotificationDeliveryResult,
  NotificationProvider,
  NotificationProviderSelection,
  NotificationRequest,
  NotificationSendResult,
  SingleNotificationRequest,
} from "./types.ts";

type DiscordCapability = Pick<DiscordWebhookProvider, "config" | "send">;
type TelegramCapability = Pick<TelegramBotProvider, "config" | "send">;

export class NotifierService {
  constructor(
    readonly discord: DiscordCapability,
    readonly telegram: TelegramCapability,
  ) {}

  async send(
    request: NotificationRequest | SingleNotificationRequest,
  ): Promise<NotificationSendResult> {
    if (request.provider) {
      await this.deliver(request);
      return { deliveries: [{ provider: request.provider, ok: true }] };
    }

    const providers = selectNotificationProviders(
      request.providers,
      Boolean(this.discord.config.webhookUrl?.trim()),
      Boolean(
        this.telegram.config.botToken?.trim() &&
          this.telegram.config.chatId?.trim(),
      ),
    );
    const deliveries = await Promise.all(
      providers.map((provider) => this.sendWithProvider(provider, request)),
    );
    const result = { deliveries };

    if (deliveries.some((delivery) => !delivery.ok)) {
      throw new NotificationSendError(result);
    }

    return result;
  }

  private deliver(request: SingleNotificationRequest): Promise<void> {
    const { provider, ...options } = request;
    return this[provider].send(options);
  }

  private async sendWithProvider(
    provider: NotificationProvider,
    request: NotificationRequest,
  ): Promise<NotificationDeliveryResult> {
    try {
      await this.deliver({
        provider,
        content: request.content,
        signal: request.signal,
      });
      return { provider, ok: true };
    } catch (error) {
      return {
        provider,
        ok: false,
        error: error instanceof Error ? error.message : "unknown error",
      };
    }
  }
}

export function selectNotificationProviders(
  requested: readonly NotificationProviderSelection[] | undefined,
  discordConfigured: boolean,
  telegramConfigured: boolean,
): NotificationProvider[] {
  const selections = requested?.length
    ? [...new Set(requested)]
    : (["auto"] as NotificationProviderSelection[]);

  if (selections.includes("auto")) {
    if (selections.length !== 1) {
      throw new TypeError(
        "auto cannot be combined with notification providers",
      );
    }

    const configured: NotificationProvider[] = [];

    if (discordConfigured) {
      configured.push("discord");
    }

    if (telegramConfigured) {
      configured.push("telegram");
    }

    if (configured.length === 0) {
      throw new Error("no notification providers are configured");
    }

    return configured;
  }

  const providers = selections.filter(
    (provider): provider is NotificationProvider => provider !== "auto",
  );
  const unavailable = providers.filter((provider) =>
    provider === "discord" ? !discordConfigured : !telegramConfigured,
  );

  if (unavailable.length > 0) {
    throw new Error(
      `notification provider is not configured: ${unavailable.join(", ")}`,
    );
  }

  return providers;
}
