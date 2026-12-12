import {
  type FetchFunction,
  fetchWithTimeout,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { DiscordWebhookConfig } from "../config.ts";
import type { DiscordNotificationRequest } from "../types.ts";

export class DiscordWebhookProvider {
  constructor(
    readonly config: DiscordWebhookConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {}

  async send(request: DiscordNotificationRequest): Promise<void> {
    const webhookUrl = this.config.webhookUrl;

    if (!webhookUrl?.trim()) {
      throw new Error("Discord webhook URL is not configured");
    }

    let url: URL;

    try {
      url = new URL(webhookUrl);
    } catch {
      throw new Error("Discord webhook URL is invalid");
    }

    if (url.protocol !== "https:") {
      throw new Error("Discord webhook URL must use HTTPS");
    }

    if (!request.content.trim()) {
      throw new TypeError("Discord notification content must not be empty");
    }

    if (request.content.length > 2_000) {
      throw new TypeError(
        "Discord notification content must not exceed 2000 characters",
      );
    }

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
            content: request.content,
            username: request.username,
            avatar_url: request.avatarUrl,
          }),
          signal: request.signal,
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Discord webhook request timed out");
      }

      throw new Error("Discord webhook request failed");
    }

    if (!response.ok) {
      throw new Error(`Discord webhook failed with status ${response.status}`);
    }
  }
}
