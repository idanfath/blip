import { installUserBinary } from "@src/shared/installation/user-installation.ts";

const result = await installUserBinary("dist/blip");
process.stdout.write(`installed ${result.binaryPath}\n`);
