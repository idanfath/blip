import { describe, expect, test } from "bun:test";

import {
  formatScriptDetails,
  formatScriptList,
  parseScriptCommand,
  scriptRunForwardsHelpFlag,
} from "@src/interfaces/cli/commands/script.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";
import type { RegisteredScript } from "@src/services/script-registry/index.ts";

describe("script CLI", () => {
  test("parses complete registration metadata", () => {
    expect(
      parseScriptCommand([
        "add",
        "./check-news.ts",
        "--name",
        "check-news",
        "--title",
        "Check news",
        "--description",
        "Fetch recent news",
        "--usage",
        "[--topic <name>] [--limit <number>]",
        "--example",
        "technology 12",
        "--example",
        "--topic science --limit 5",
        "--runtime",
        "bun",
        "--move",
      ]),
    ).toEqual({
      operation: "add",
      input: {
        sourcePath: "./check-news.ts",
        name: "check-news",
        title: "Check news",
        description: "Fetch recent news",
        usage: "[--topic <name>] [--limit <number>]",
        examples: ["technology 12", "--topic science --limit 5"],
        runtime: "bun",
        move: true,
      },
    });
  });

  test("forwards all run arguments and accepts an optional separator", () => {
    expect(
      parseScriptCommand(["run", "check-news", "--topic", "technology", "12"]),
    ).toEqual({
      operation: "run",
      name: "check-news",
      args: ["--topic", "technology", "12"],
    });
    expect(parseScriptCommand(["run", "check-news", "--", "--help"])).toEqual({
      operation: "run",
      name: "check-news",
      args: ["--help"],
    });
  });

  test("keeps help flags for registered scripts after their name", () => {
    expect(
      scriptRunForwardsHelpFlag(["script", "run", "check", "--help"]),
    ).toBe(true);
    expect(scriptRunForwardsHelpFlag(["script", "run", "check", "-h"])).toBe(
      true,
    );
    expect(scriptRunForwardsHelpFlag(["script", "run", "--help"])).toBe(false);
    expect(scriptRunForwardsHelpFlag(["help", "script", "run"])).toBe(false);
  });

  test("parses list, show, path, and remove commands", () => {
    expect(parseScriptCommand(["list", "--json"])).toEqual({
      operation: "list",
      json: true,
    });
    expect(parseScriptCommand(["show", "check", "--json"])).toEqual({
      operation: "show",
      name: "check",
      json: true,
    });
    expect(parseScriptCommand(["path", "check"])).toEqual({
      operation: "path",
      name: "check",
    });
    expect(parseScriptCommand(["remove", "check"])).toEqual({
      operation: "remove",
      name: "check",
    });
  });

  test("formats lists and script details", () => {
    const script = createScript();
    expect(formatScriptList([])).toBe("No registered scripts\n");
    expect(formatScriptList([script])).toBe(
      "check-news\tbun\tFetch recent news\n",
    );
    expect(formatScriptDetails(script)).toContain(
      "Usage: blip script run check-news [--topic <name>] [--limit <number>]",
    );
    expect(formatScriptDetails(script)).toContain(
      "Example: blip script run check-news technology 12",
    );
  });

  test("rejects invalid commands and options", () => {
    expect(() => parseScriptCommand([])).toThrow(CliUsageError);
    expect(() => parseScriptCommand(["list", "--unknown"])).toThrow(
      "unknown option",
    );
    expect(() =>
      parseScriptCommand(["add", "script.ts", "--runtime", "ruby"]),
    ).toThrow("--runtime must be one of");
    expect(() => parseScriptCommand(["run", "--help"])).toThrow(
      "script name is required",
    );
  });
});

function createScript(): RegisteredScript {
  return {
    schemaVersion: 1,
    name: "check-news",
    title: "Check news",
    description: "Fetch recent news",
    usage: "[--topic <name>] [--limit <number>]",
    examples: ["technology 12"],
    runtime: "bun",
    entrypoint: "main.ts",
    packagePath: "/data/blip/scripts/check-news",
    entrypointPath: "/data/blip/scripts/check-news/main.ts",
  };
}
