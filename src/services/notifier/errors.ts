import type { NotificationSendResult } from "./types.ts";

export class NotificationSendError extends Error {
  constructor(readonly result: NotificationSendResult) {
    super("one or more notification providers failed");
    this.name = "NotificationSendError";
  }
}
