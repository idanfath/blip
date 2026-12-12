import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";

import { resolveXdgHome } from "@src/shared/files/xdg-home.ts";

import type { Environment } from "./env.ts";

export function readRuntimeEnvironment(
  environment: Environment = Bun.env,
): Environment {
  const explicitPath = readExplicitEnvironmentFile(environment.BLIP_ENV_FILE);
  const path = explicitPath ?? getDefaultEnvironmentFilePath(environment);
  let fileEnvironment: Environment;

  try {
    fileEnvironment = copyDefinedEnvironment(
      parseEnv(readFileSync(path, "utf8")),
    );
  } catch (error) {
    if (isFileNotFoundError(error) && explicitPath === undefined) {
      return copyDefinedEnvironment(environment);
    }

    if (isFileNotFoundError(error)) {
      throw new Error(`Blip environment file was not found: ${path}`);
    }

    throw new Error(`Blip environment file could not be read: ${path}`);
  }

  return {
    ...fileEnvironment,
    ...copyDefinedEnvironment(environment),
  };
}

export function getDefaultEnvironmentFilePath(
  environment: Environment = Bun.env,
): string {
  return join(resolveXdgHome(environment, "XDG_CONFIG_HOME"), "blip", ".env");
}

function readExplicitEnvironmentFile(
  value: string | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const path = value.trim();

  if (!path) {
    throw new TypeError("BLIP_ENV_FILE must not be empty");
  }

  return resolve(path);
}

function copyDefinedEnvironment(environment: Environment): Environment {
  return Object.fromEntries(
    Object.entries(environment).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

function isFileNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
