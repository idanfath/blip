import { version } from "../../../../package.json";
import installer from "../../../../install.sh" with { type: "text" };
import {
  createUserInstallationPaths,
  installUserBinary,
  readUserInstallationManifest,
} from "@src/shared/installation/user-installation.ts";
import { CliUsageError } from "../errors.ts";

declare const BLIP_STANDALONE: boolean;
const standalone = typeof BLIP_STANDALONE !== "undefined" && BLIP_STANDALONE;

export async function runVersion(args: readonly string[]): Promise<number> {
  if (args.length) throw new CliUsageError(`unknown option: ${args[0]}`);
  process.stdout.write(`blip ${version}\n`);
  return 0;
}

export async function installSelf(): Promise<number> {
  if (!standalone) throw new Error("installation requires a standalone binary");
  await installUserBinary(process.execPath);
  return 0;
}

export async function runUpdate(args: readonly string[]): Promise<number> {
  if (args.length) throw new CliUsageError(`unknown option: ${args[0]}`);
  if (
    !standalone ||
    process.execPath !== createUserInstallationPaths().binaryPath ||
    !(await readUserInstallationManifest())
  ) {
    throw new Error(
      "run update from the managed ~/.local/bin/blip installation",
    );
  }
  const child = Bun.spawn(["/bin/sh", "-s", "--", "--update", version], {
    stdin: new Blob([installer]),
    stdout: "inherit",
    stderr: "inherit",
  });
  return await child.exited;
}
