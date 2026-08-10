import { createBlip } from "@src/bootstrap.ts";
import {
  NotificationSendError,
  notificationProviderSelections,
  type NotificationProviderSelection,
  type NotificationSendResult,
} from "@src/services/notifier/index.ts";

import { CliUsageError } from "../errors.ts";

export type ParsedNotifyCommand = {
  providers: NotificationProviderSelection[];
  request: {
    content: string;
    username?: string;
    avatarUrl?: string;
    chatId?: string;
  };
};

export async function runNotify(args: readonly string[]): Promise<number> {
  const command = parseNotifyCommand(args);
  const notifier = createBlip().notifier;

  if (command.providers.length === 1) {
    const provider = command.providers[0];

    if (provider === "discord") {
      await notifier.discord.send({
        content: command.request.content,
        username: command.request.username,
        avatarUrl: command.request.avatarUrl,
      });
      printNotificationResult({
        deliveries: [{ provider: "discord", ok: true }],
      });
      return 0;
    }

    if (provider === "telegram") {
      await notifier.telegram.send({
        content: command.request.content,
        chatId: command.request.chatId,
      });
      printNotificationResult({
        deliveries: [{ provider: "telegram", ok: true }],
      });
      return 0;
    }
  }

  try {
    const result = await notifier.send({
      content: command.request.content,
      providers: command.providers,
    });
    printNotificationResult(result);
    return 0;
  } catch (error) {
    if (error instanceof NotificationSendError) {
      printNotificationResult(error.result);
      return 1;
    }

    throw error;
  }
}

export function parseNotifyCommand(
  args: readonly string[],
): ParsedNotifyCommand {
  const content = args[0];

  if (!content) {
    throw new CliUsageError("notification message is required");
  }

  let providers: NotificationProviderSelection[] = ["auto"];
  let username: string | undefined;
  let avatarUrl: string | undefined;
  let chatId: string | undefined;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      providers = readProviders(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--username") {
      username = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--avatar-url") {
      avatarUrl = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--chat-id") {
      chatId = readOptionValue(args, ++index, option);
      continue;
    }

    throw new CliUsageError(`unknown option: ${option}`);
  }

  const hasDiscordOptions = Boolean(username || avatarUrl);
  const hasTelegramOptions = Boolean(chatId);

  if (
    (providers.length !== 1 || providers[0] === "auto") &&
    (hasDiscordOptions || hasTelegramOptions)
  ) {
    throw new CliUsageError(
      "provider-specific options require exactly one explicit provider",
    );
  }

  if (providers[0] === "discord" && hasTelegramOptions) {
    throw new CliUsageError("--chat-id requires --provider telegram");
  }

  if (providers[0] === "telegram" && hasDiscordOptions) {
    throw new CliUsageError(
      "--username and --avatar-url require --provider discord",
    );
  }

  return {
    providers,
    request: {
      content,
      username,
      avatarUrl,
      chatId,
    },
  };
}

function readProviders(value: string): NotificationProviderSelection[] {
  const providers = [...new Set(value.split(",").map((item) => item.trim()))];

  if (providers.some((provider) => provider === "")) {
    throw new CliUsageError("--provider contains an empty provider");
  }

  for (const provider of providers) {
    if (
      !(notificationProviderSelections as readonly string[]).includes(provider)
    ) {
      throw new CliUsageError(`unknown notification provider: ${provider}`);
    }
  }

  if (providers.includes("auto") && providers.length !== 1) {
    throw new CliUsageError(
      "auto cannot be combined with notification providers",
    );
  }

  return providers as NotificationProviderSelection[];
}

function printNotificationResult(result: NotificationSendResult): void {
  console.log("notification delivery");

  for (const delivery of result.deliveries) {
    if (delivery.ok) {
      console.log(`  ${delivery.provider}: sent`);
    } else {
      console.error(`  ${delivery.provider}: failed: ${delivery.error}`);
    }
  }
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (!value) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}
