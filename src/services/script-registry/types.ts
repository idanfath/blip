import type { ProcessResult } from "@src/shared/process/types.ts";

export const scriptRuntimes = ["bun", "python3", "bash"] as const;
export type ScriptRuntime = (typeof scriptRuntimes)[number];

export type ScriptManifest = {
  schemaVersion: 1;
  name: string;
  title: string;
  description?: string;
  usage?: string;
  examples?: string[];
  runtime: ScriptRuntime;
  entrypoint: string;
};

export type RegisteredScript = ScriptManifest & {
  packagePath: string;
  entrypointPath: string;
};

export type AddScriptInput = {
  sourcePath: string;
  name?: string;
  title?: string;
  description?: string;
  usage?: string;
  examples?: readonly string[];
  runtime?: ScriptRuntime;
  entrypoint?: string;
  move?: boolean;
};

export type AddScriptResult = {
  script: RegisteredScript;
  sourceRemoved: boolean;
};

export type RemoveScriptResult = {
  name: string;
  packagePath: string;
};

export type RunScriptResult = ProcessResult & {
  script: RegisteredScript;
};
