import { uninstallUserInstallation } from "@src/shared/installation/user-installation.ts";

import { CliUsageError } from "../errors.ts";

export async function runUninstall(args: readonly string[]): Promise<number> {
  if (args.length > 0) {
    throw new CliUsageError(`unknown option: ${args[0]}`);
  }

  const result = await uninstallUserInstallation();

  for (const path of result.removedPaths) {
    process.stdout.write(`removed ${path}\n`);
  }

  process.stdout.write("Blip configuration and data were preserved\n");
  return 0;
}
