import { CliUsageError } from "../errors.ts";
import type { CliCommandSpec, ResolvedCliHelp } from "./types.ts";

const helpFlags = new Set(["--help", "-h"]);

export function resolveHelpRequest(
  root: CliCommandSpec,
  args: readonly string[],
): ResolvedCliHelp | undefined {
  if (args.length === 0) {
    return { command: root, path: [] };
  }

  if (args[0] === "help") {
    const path = args.slice(1).filter((value) => !helpFlags.has(value));
    return resolveExplicitPath(root, path);
  }

  const helpIndex = args.findIndex((value) => helpFlags.has(value));

  if (helpIndex >= 0) {
    return resolveInlinePath(root, args.slice(0, helpIndex));
  }

  return resolveNonRunnableGroup(root, args);
}

export function resolveCommandContext(
  root: CliCommandSpec,
  args: readonly string[],
): ResolvedCliHelp {
  let command = root;
  const path: string[] = [];

  for (const token of args) {
    if (token.startsWith("-")) {
      break;
    }

    const child = command.subcommands?.find((value) => value.name === token);

    if (!child) {
      break;
    }

    command = child;
    path.push(token);
  }

  return { command, path };
}

function resolveExplicitPath(
  root: CliCommandSpec,
  tokens: readonly string[],
): ResolvedCliHelp {
  let command = root;
  const path: string[] = [];

  for (const token of tokens) {
    const child = findChild(command, token);

    if (!child) {
      throw new CliUsageError(
        `unknown help topic: ${[...path, token].join(" ")}`,
      );
    }

    command = child;
    path.push(token);
  }

  return { command, path };
}

function resolveInlinePath(
  root: CliCommandSpec,
  tokens: readonly string[],
): ResolvedCliHelp {
  let command = root;
  const path: string[] = [];

  for (const token of tokens) {
    if (token.startsWith("-")) {
      break;
    }

    const child = findChild(command, token);

    if (!child) {
      if (path.length === 0) {
        throw new CliUsageError(`unknown command: ${token}`);
      }

      if (command.runnable === false && command.subcommands?.length) {
        throw new CliUsageError(
          `unknown help topic: ${[...path, token].join(" ")}`,
        );
      }

      break;
    }

    command = child;
    path.push(token);
  }

  return { command, path };
}

function resolveNonRunnableGroup(
  root: CliCommandSpec,
  tokens: readonly string[],
): ResolvedCliHelp | undefined {
  let command = root;
  const path: string[] = [];

  for (const token of tokens) {
    const child = command.subcommands?.find((value) => value.name === token);

    if (!child) {
      return undefined;
    }

    command = child;
    path.push(token);
  }

  return command.runnable === false ? { command, path } : undefined;
}

function findChild(
  command: CliCommandSpec,
  name: string,
): CliCommandSpec | undefined {
  return (
    command.subcommands?.find((value) => value.name === name) ??
    command.topics?.find((value) => value.name === name)
  );
}
