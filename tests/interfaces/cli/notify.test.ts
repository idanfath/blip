import { describe, expect, test } from "bun:test";

import { parseNotifyCommand } from "@src/interfaces/cli/commands/notify.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

describe("parseNotifyCommand", () => {
  test("defaults to automatic broadcast", () => {
    expect(parseNotifyCommand(["Download complete"])).toEqual({
      providers: ["auto"],
      request: {
        content: "Download complete",
        username: undefined,
        avatarUrl: undefined,
        chatId: undefined,
      },
    });
  });

  test("parses and deduplicates several providers", () => {
    expect(
      parseNotifyCommand([
        "Download complete",
        "--provider",
        "discord,telegram,discord",
      ]),
    ).toMatchObject({
      providers: ["discord", "telegram"],
    });
  });

  test("parses Discord-specific options", () => {
    expect(
      parseNotifyCommand([
        "Download complete",
        "--provider",
        "discord",
        "--username",
        "Blip",
        "--avatar-url",
        "https://example.com/avatar.png",
      ]),
    ).toEqual({
      providers: ["discord"],
      request: {
        content: "Download complete",
        username: "Blip",
        avatarUrl: "https://example.com/avatar.png",
        chatId: undefined,
      },
    });
  });

  test("parses a Telegram chat override", () => {
    expect(
      parseNotifyCommand([
        "Download complete",
        "--provider",
        "telegram",
        "--chat-id",
        "123456789",
      ]),
    ).toMatchObject({
      providers: ["telegram"],
      request: {
        content: "Download complete",
        chatId: "123456789",
      },
    });
  });

  test("rejects provider-specific options in automatic mode", () => {
    expect(() => parseNotifyCommand(["hello", "--username", "Blip"])).toThrow(
      CliUsageError,
    );
  });

  test("rejects provider-specific options with several providers", () => {
    expect(() =>
      parseNotifyCommand([
        "hello",
        "--provider",
        "discord,telegram",
        "--chat-id",
        "123",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects incompatible provider-specific options", () => {
    expect(() =>
      parseNotifyCommand([
        "hello",
        "--provider",
        "telegram",
        "--username",
        "Blip",
      ]),
    ).toThrow(CliUsageError);
  });

  test("rejects auto combined with a named provider", () => {
    expect(() =>
      parseNotifyCommand(["hello", "--provider", "auto,discord"]),
    ).toThrow(CliUsageError);
  });

  test("rejects an unknown provider", () => {
    expect(() => parseNotifyCommand(["hello", "--provider", "ntfy"])).toThrow(
      CliUsageError,
    );
  });

  test("rejects a missing message", () => {
    expect(() => parseNotifyCommand([])).toThrow(CliUsageError);
  });
});
