import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { TelegramBotConfig } from "../config.ts";
import type { TelegramNotificationRequest } from "../types.ts";

export class TelegramBotProvider {
  constructor(
    readonly config: TelegramBotConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async send(request: TelegramNotificationRequest): Promise<void> {
    const credential = this.config.botToken;
    const chatId = request.chatId ?? this.config.chatId;

    if (!credential?.trim()) {
      throw new Error("Telegram bot token is not configured");
    }

    if (!chatId?.trim()) {
      throw new Error("Telegram chat ID is not configured");
    }

    if (!request.content.trim()) {
      throw new TypeError("Telegram notification content must not be empty");
    }

    if (request.content.length > 4_096) {
      throw new TypeError(
        "Telegram notification content must not exceed 4096 characters",
      );
    }

    const url = new URL("https://api.telegram.org");
    url.pathname = ["/bot", credential, "/sendMessage"].join("");

    let response: Response;

    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            chat_id: chatId,
            text: request.content,
          }),
          signal: request.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Telegram Bot API request timed out");
      }

      throw new Error("Telegram Bot API request failed");
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      if (!response.ok) {
        throw new Error(
          `Telegram Bot API failed with status ${response.status}`,
        );
      }

      throw new Error("Telegram Bot API returned invalid JSON");
    }

    const description = readDescription(payload, credential);

    if (!response.ok) {
      throw new Error(
        `Telegram Bot API failed with status ${response.status}${description ? `: ${description}` : ""}`,
      );
    }

    if (!isSuccessfulResponse(payload)) {
      throw new Error(
        `Telegram Bot API rejected the request${description ? `: ${description}` : ""}`,
      );
    }
  }
}

function readDescription(
  value: unknown,
  credential: string,
): string | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    !("description" in value) ||
    typeof value.description !== "string"
  ) {
    return undefined;
  }

  return value.description.split(credential).join("<bot-token>");
}

function isSuccessfulResponse(value: unknown): value is { ok: true } {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    value.ok === true
  );
}
