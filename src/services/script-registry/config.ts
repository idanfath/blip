import { join } from "node:path";

import { resolveXdgHome } from "@src/shared/files/xdg-home.ts";

import type { ScriptRuntime } from "./types.ts";

export type ScriptRegistryEnvironment = Record<string, string | undefined>;

export type ScriptRegistryConfig = {
  rootDir: string;
  runtimeCommands: Record<ScriptRuntime, string>;
};

export function createDefaultScriptRegistryConfig(
  environment: ScriptRegistryEnvironment = Bun.env,
): ScriptRegistryConfig {
  const dataHome = resolveXdgHome(environment, "XDG_DATA_HOME");

  return {
    rootDir: join(dataHome, "blip", "scripts"),
    runtimeCommands: {
      bun: "bun",
      python3: "python3",
      bash: "bash",
    },
  };
}
