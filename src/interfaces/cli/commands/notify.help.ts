import { notificationProviderSelections } from "@src/services/notifier/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

export const notifyHelp: CliCommandSpec = {
  name: "notify",
  summary: "Send a notification through configured providers",
  usage: ["blip notify <message> [options]"],
  arguments: [
    {
      name: "message",
      description: "Notification content",
    },
  ],
  options: [
    {
      flags: ["--provider"],
      valueName: "providers",
      description: "Select auto or comma-separated providers",
      choices: notificationProviderSelections,
      defaultValue: "auto",
    },
    {
      flags: ["--username"],
      valueName: "name",
      description: "Override the Discord username",
      notes: ["Requires exactly --provider discord"],
    },
    {
      flags: ["--avatar-url"],
      valueName: "url",
      description: "Override the Discord avatar URL",
      notes: ["Requires exactly --provider discord"],
    },
    {
      flags: ["--chat-id"],
      valueName: "id",
      description: "Override the Telegram chat ID",
      notes: ["Requires exactly --provider telegram"],
    },
  ],
};
