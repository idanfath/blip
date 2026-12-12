import { rmSync } from "node:fs";
import { delimiter, join } from "node:path";
import { createTestEnvironment } from "./environment.ts";

const launchRoot = process.env.BLIP_TEST_ROOT;
export const isolatedLaunch = Boolean(
  launchRoot &&
    process.env.HOME === join(launchRoot, "home") &&
    process.env.PATH?.startsWith(`${join(launchRoot, "bin")}${delimiter}`),
);
if (isolatedLaunch) {
  delete process.env.BLIP_TEST_ROOT;
} else {
  const { root, env } = createTestEnvironment();
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, env);
  process.on("exit", () => rmSync(root, { recursive: true, force: true }));
}

globalThis.fetch = (() => {
  throw new Error("Real network access is disabled in tests");
}) as unknown as typeof fetch;
