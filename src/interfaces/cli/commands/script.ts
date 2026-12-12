import { createBlip } from "@src/bootstrap.ts";
import {
  scriptRuntimes,
  type AddScriptInput,
  type RegisteredScript,
  type ScriptRuntime,
} from "@src/services/script-registry/index.ts";

import { CliUsageError } from "../errors.ts";
import { readOptionValue } from "../option-value.ts";
import { scriptHelp } from "./script.help.ts";

export type ParsedScriptCommand =
  | { operation: "add"; input: AddScriptInput }
  | { operation: "list"; json: boolean }
  | { operation: "show"; name: string; json: boolean }
  | { operation: "path"; name: string }
  | { operation: "run"; name: string; args: string[] }
  | { operation: "remove"; name: string };

export async function runScript(args: readonly string[]): Promise<number> {
  const command = parseScriptCommand(args);
  const registry = createBlip().scriptRegistry;

  if (command.operation === "add") {
    const result = await registry.add(command.input);
    process.stdout.write(
      `${result.sourceRemoved ? "moved" : "registered"} ${result.script.name} ${result.script.packagePath}\n`,
    );
    return 0;
  }

  if (command.operation === "list") {
    const scripts = await registry.list();
    process.stdout.write(
      command.json
        ? `${JSON.stringify(scripts, null, 2)}\n`
        : formatScriptList(scripts),
    );
    return 0;
  }

  if (command.operation === "show") {
    const script = await registry.get(command.name);
    process.stdout.write(
      command.json
        ? `${JSON.stringify(script, null, 2)}\n`
        : formatScriptDetails(script),
    );
    return 0;
  }

  if (command.operation === "path") {
    const script = await registry.get(command.name);
    process.stdout.write(`${script.packagePath}\n`);
    return 0;
  }

  if (command.operation === "remove") {
    const result = await registry.remove(command.name);
    process.stdout.write(`removed ${result.name} ${result.packagePath}\n`);
    return 0;
  }

  const result = await registry.run(command.name, command.args);
  return result.exitCode;
}

export function parseScriptCommand(
  args: readonly string[],
): ParsedScriptCommand {
  const operation = args[0];
  if (operation === "add") return parseAddCommand(args.slice(1));
  if (operation === "list") {
    return { operation, json: parseJsonOnlyOptions(args.slice(1)) };
  }
  if (operation === "show") {
    const name = readRequiredValue(args, 1, "script name");
    return { operation, name, json: parseJsonOnlyOptions(args.slice(2)) };
  }
  if (operation === "path" || operation === "remove") {
    const name = readRequiredValue(args, 1, "script name");
    if (args.length > 2) throw new CliUsageError(`unknown option: ${args[2]}`);
    return { operation, name };
  }
  if (operation === "run") {
    const name = readRequiredValue(args, 1, "script name");
    const scriptArgs = args.slice(2);
    return {
      operation,
      name,
      args: scriptArgs[0] === "--" ? scriptArgs.slice(1) : scriptArgs,
    };
  }
  throw new CliUsageError(`unknown script operation: ${operation}`);
}

export function scriptRunForwardsHelpFlag(args: readonly string[]): boolean {
  return (
    args[0] === "script" &&
    args[1] === "run" &&
    Boolean(args[2] && !args[2]!.startsWith("-")) &&
    args.slice(3).some((value) => value === "--help" || value === "-h")
  );
}

export function formatScriptList(scripts: readonly RegisteredScript[]): string {
  if (scripts.length === 0) return "No registered scripts\n";
  return `${scripts
    .map(
      (script) =>
        `${script.name}\t${script.runtime}\t${script.description ?? script.title}`,
    )
    .join("\n")}\n`;
}

export function formatScriptDetails(script: RegisteredScript): string {
  const lines = [
    `Name: ${script.name}`,
    `Title: ${script.title}`,
    `Runtime: ${script.runtime}`,
    `Entrypoint: ${script.entrypoint}`,
    `Path: ${script.packagePath}`,
  ];
  if (script.description) lines.push(`Description: ${script.description}`);
  lines.push(
    `Usage: blip script run ${script.name}${script.usage ? ` ${script.usage}` : ""}`,
  );
  for (const example of script.examples ?? []) {
    lines.push(`Example: blip script run ${script.name} ${example}`);
  }
  return `${lines.join("\n")}\n`;
}

const addFlags = scriptHelp.subcommands
  ?.find((command) => command.name === "add")
  ?.options?.flatMap((option) => option.flags);

function parseAddCommand(args: readonly string[]): ParsedScriptCommand {
  const sourcePath = readRequiredValue(args, 0, "script source");
  let name: string | undefined;
  let title: string | undefined;
  let description: string | undefined;
  let usage: string | undefined;
  let entrypoint: string | undefined;
  let runtime: ScriptRuntime | undefined;
  let move = false;
  const examples: string[] = [];

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--move") {
      move = true;
      continue;
    }
    if (option === "--name") {
      name = readOptionValue(args, ++index, option).trim();
      continue;
    }
    if (option === "--title") {
      title = readOptionValue(args, ++index, option).trim();
      continue;
    }
    if (option === "--description") {
      description = readOptionValue(args, ++index, option).trim();
      continue;
    }
    if (option === "--usage") {
      usage = readOptionValue(args, ++index, option, addFlags).trim();
      continue;
    }
    if (option === "--example") {
      examples.push(readOptionValue(args, ++index, option, addFlags).trim());
      continue;
    }
    if (option === "--entry") {
      entrypoint = readOptionValue(args, ++index, option).trim();
      continue;
    }
    if (option === "--runtime") {
      runtime = readRuntime(readOptionValue(args, ++index, option).trim());
      continue;
    }
    throw new CliUsageError(`unknown option: ${option}`);
  }

  return {
    operation: "add",
    input: {
      sourcePath,
      ...(name ? { name } : {}),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(usage ? { usage } : {}),
      ...(examples.length > 0 ? { examples } : {}),
      ...(entrypoint ? { entrypoint } : {}),
      ...(runtime ? { runtime } : {}),
      move,
    },
  };
}

function parseJsonOnlyOptions(args: readonly string[]): boolean {
  let json = false;
  for (const option of args) {
    if (option !== "--json")
      throw new CliUsageError(`unknown option: ${option}`);
    json = true;
  }
  return json;
}

function readRuntime(value: string): ScriptRuntime {
  if ((scriptRuntimes as readonly string[]).includes(value)) {
    return value as ScriptRuntime;
  }
  throw new CliUsageError(
    `--runtime must be one of: ${scriptRuntimes.join(", ")}`,
  );
}

function readRequiredValue(
  args: readonly string[],
  index: number,
  label: string,
): string {
  const value = args[index]?.trim();
  if (!value || value.startsWith("-")) {
    throw new CliUsageError(`${label} is required`);
  }
  return value;
}
