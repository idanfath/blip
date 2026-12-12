import { expect, spyOn, test } from "bun:test";

import {
  parseScriptCommand,
  scriptRunForwardsHelpFlag,
} from "@src/interfaces/cli/commands/script.ts";
import { searchHelp } from "@src/interfaces/cli/commands/search.help.ts";
import { parseSearchCommand } from "@src/interfaces/cli/commands/search.ts";
import { rootCommandSpec } from "@src/interfaces/cli/help/spec.ts";
import { commandNames, main } from "@src/interfaces/cli/index.ts";

test("root help and dispatch expose the same commands", async () => {
  expect([...commandNames].sort()).toEqual(
    (rootCommandSpec.subcommands ?? []).map((command) => command.name).sort(),
  );
  const stderr = spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const name of ["__proto__", "constructor", "toString", "unknown"]) {
      expect(await main([name])).toBe(2);
      expect(stderr).toHaveBeenCalledWith(
        expect.stringContaining(`unknown command: ${name}`),
      );
    }
  } finally {
    stderr.mockRestore();
  }
});

test("script run forwards help flags to the script", () => {
  const args = ["script", "run", "example", "--", "--help", "-h"];
  expect(scriptRunForwardsHelpFlag(args)).toBe(true);
  expect(parseScriptCommand(args.slice(1))).toEqual({
    operation: "run",
    name: "example",
    args: ["--help", "-h"],
  });
  expect(scriptRunForwardsHelpFlag(["script", "run", "--help"])).toBe(false);
});

test("search help flags match parsed options", () => {
  const examples: Record<string, { args: string[]; expected: object }> = {
    "--provider": {
      args: ["--provider", "exa"],
      expected: { provider: "exa" },
    },
    "--limit": { args: ["--limit", "3"], expected: { maxResults: 3 } },
    "--type": {
      args: ["--provider", "exa", "--type", "fast"],
      expected: { searchType: "fast" },
    },
    "--category": {
      args: ["--provider", "exa", "--category", "news"],
      expected: { category: "news" },
    },
    "--country": {
      args: ["--provider", "exa", "--country", "US"],
      expected: { country: "us" },
    },
    "--fresh": { args: ["--fresh"], expected: { fresh: true } },
    "--json": { args: ["--json"], expected: { json: true } },
    "--out": {
      args: ["--out", "result.json"],
      expected: { outputPath: "result.json" },
    },
    "--force": {
      args: ["--out", "result.json", "--force"],
      expected: { overwrite: true },
    },
  };
  expect(searchHelp.options?.flatMap((option) => option.flags).sort()).toEqual(
    Object.keys(examples).sort(),
  );
  for (const { args, expected } of Object.values(examples)) {
    expect(parseSearchCommand(["query", ...args])).toMatchObject(expected);
  }
  expect(() => parseSearchCommand(["query", "--unknown"])).toThrow(
    "unknown option: --unknown",
  );
});
