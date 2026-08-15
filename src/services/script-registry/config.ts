import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

import type { ScriptRuntime } from "./types.ts";

export type ScriptRegistryEnvironment = Record<string, string | undefined>;

export type ScriptRegistryConfig = {
  rootDir: string;
  runtimeCommands: Record<ScriptRuntime, string>;
};

export function createDefaultScriptRegistryConfig(
  environment: ScriptRegistryEnvironment = Bun.env,
): ScriptRegistryConfig {
  const home = resolve(environment.HOME?.trim() || homedir());
  const configuredDataHome = environment.XDG_DATA_HOME?.trim();
  const dataHome =
    configuredDataHome && isAbsolute(configuredDataHome)
      ? configuredDataHome
      : join(home, ".local", "share");

  return {
    rootDir: join(dataHome, "blip", "scripts"),
    runtimeCommands: {
      bun: "bun",
      python3: "python3",
      bash: "bash",
    },
  };
}
