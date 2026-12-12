import { expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("installer pins downloads, checks integrity and skips older releases", async () => {
  const root = await mkdtemp(join(tmpdir(), "blip install-"));
  try {
    const bin = join(root, "tools");
    await mkdir(bin);
    const curl = join(bin, "curl");
    await writeFile(
      curl,
      `#!/bin/sh
set -eu
while [ "$1" != "-o" ]; do shift; done
case "$3" in
  https://github.com/idanfath/blip/releases/latest/download/VERSION) printf '%s\\n' "$VERSION" > "$2" ;;
  https://github.com/idanfath/blip/releases/download/v1.10.0/blip-linux-x64.sha256) echo "$DIGEST" > "$2" ;;
  https://github.com/idanfath/blip/releases/download/v1.10.0/blip-linux-x64) printf %s "$BINARY" > "$2" ;;
  *) exit 99 ;;
esac
`,
    );
    await chmod(curl, 0o755);
    for (const [tool, body] of [
      ["uname", 'if [ "$1" = -s ]; then echo Linux; else echo x86_64; fi'],
      ["getconf", "exit 0"],
    ] as const) {
      await writeFile(join(bin, tool), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    const binary =
      '#!/bin/sh\ncase "$1" in --version) echo "blip 1.10.0";; --install-user) echo installed >> "$HOME/log";; *) exit 1;; esac\n';
    const digest = new Bun.CryptoHasher("sha256").update(binary).digest("hex");
    function run(version: string, checksum = digest) {
      return Bun.spawnSync({
        cmd: ["/bin/sh", resolve("install.sh"), "--update", "1.9.0"],
        cwd: root,
        env: {
          HOME: root,
          PATH: `${bin}:${Bun.env.PATH}`,
          VERSION: version,
          DIGEST: checksum,
          BINARY: binary,
        },
      });
    }

    expect(run("1.8.0").stdout.toString()).toContain("up to date");
    expect(run("1.9.0").stdout.toString()).toContain("up to date");
    expect(run("../bad").exitCode).not.toBe(0);
    expect(run("1.10.0", "0".repeat(64)).stderr.toString()).toContain(
      "SHA-256 verification failed",
    );
    expect(await Bun.file(join(root, "log")).exists()).toBe(false);
    expect(run("1.10.0").exitCode).toBe(0);
    expect(await Bun.file(join(root, "log")).text()).toBe("installed\n");
    expect(await readdir(join(root, ".local/bin"))).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
