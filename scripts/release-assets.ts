import { chmod } from "node:fs/promises";
import { version } from "../package.json";

if (
  process.platform !== "linux" ||
  process.arch !== "x64" ||
  Bun.spawnSync(["getconf", "GNU_LIBC_VERSION"]).exitCode !== 0
) {
  throw new Error("release assets require Linux x64 glibc");
}
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("expected a stable release version");
const asset = "dist/blip-linux-x64";
const binary = Bun.file("dist/blip");
const result = Bun.spawnSync(["dist/blip", "--version"]);
if (
  result.exitCode !== 0 ||
  result.stdout.toString().trim() !== `blip ${version}`
) {
  throw new Error("compiled version does not match package.json");
}
const digest = new Bun.CryptoHasher("sha256")
  .update(await binary.arrayBuffer())
  .digest("hex");
await Bun.write(asset, binary);
await chmod(asset, 0o755);
await Bun.write(`${asset}.sha256`, `${digest}\n`);
await Bun.write("dist/VERSION", `${version}\n`);
console.log(`Prepared v${version} release assets in dist/`);
