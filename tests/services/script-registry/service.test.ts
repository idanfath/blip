import { afterEach, describe, expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";
import {
  ScriptRegistryService,
  type ScriptRegistryConfig,
} from "@src/services/script-registry/index.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("ScriptRegistryService", () => {
  test("registers, lists, runs, and removes a single Bun script", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "Check News.ts");
    const registryDir = join(root, "registry");
    await writeFile(sourcePath, "console.log(Bun.argv.slice(2));\n");
    const processCalls: ProcessCall[] = [];
    const service = createService(registryDir, processCalls);

    const added = await service.add({
      sourcePath,
      title: "Check news",
      description: "Fetch recent news",
      usage: "[--topic <name>] [--limit <number>]",
      examples: ["--topic technology --limit 12"],
    });

    expect(added.sourceRemoved).toBe(false);
    expect(added.script).toMatchObject({
      schemaVersion: 1,
      name: "check-news",
      title: "Check news",
      runtime: "bun",
      entrypoint: "Check News.ts",
    });
    expect(await Bun.file(sourcePath).exists()).toBe(true);
    expect((await service.list()).map((script) => script.name)).toEqual([
      "check-news",
    ]);

    const run = await service.run("check-news", [
      "--topic",
      "technology",
      "--limit",
      "12",
    ]);
    expect(run.exitCode).toBe(0);
    expect(processCalls).toEqual([
      {
        command: "bun-test",
        args: [
          join(registryDir, "check-news", "Check News.ts"),
          "--topic",
          "technology",
          "--limit",
          "12",
        ],
        options: {
          cwd: join(registryDir, "check-news"),
          stdio: "inherit",
        },
      },
    ]);

    const removed = await service.remove("check-news");
    expect(removed.packagePath).toBe(join(registryDir, "check-news"));
    expect(await service.list()).toEqual([]);
  });

  test("moves a multi-file Python package after complete registration", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "product-checker");
    const registryDir = join(root, "registry");
    await mkdir(sourcePath);
    await writeFile(join(sourcePath, "main.py"), "from helper import value\n");
    await writeFile(join(sourcePath, "helper.py.txt"), "value = 1\n");
    const service = createService(registryDir);

    const result = await service.add({ sourcePath, move: true });

    expect(result.sourceRemoved).toBe(true);
    expect(result.script).toMatchObject({
      name: "product-checker",
      runtime: "python3",
      entrypoint: "main.py",
    });
    expect(await Bun.file(sourcePath).exists()).toBe(false);
    expect(
      await Bun.file(join(result.script.packagePath, "helper.py.txt")).text(),
    ).toBe("value = 1\n");
  });

  test("restores a moved directory when staging fails", async () => {
    const root = await makeTemporaryDirectory();
    const source = join(root, "example");
    await mkdir(source);
    await writeFile(join(source, "main.ts"), "original");
    await chmod(source, 0o755);
    // isolate the filesystem mock from other test modules
    const result = Bun.spawnSync(
      [
        process.execPath,
        "--no-env-file",
        "-e",
        `
      import { mock } from "bun:test";
      import * as fs from "node:fs/promises";
      const real = { ...fs };
      mock.module("node:fs/promises", () => ({
        ...real,
        chmod: async (path, mode) => {
          if (path.includes(".register-")) throw Error("staging failure");
          return real.chmod(path, mode);
        },
        writeFile: async () => { throw Error("staging failure"); },
      }));
      const { ScriptRegistryService } = await import("@src/services/script-registry/service.ts");
      const registry = new ScriptRegistryService({rootDir: process.argv[1] + "/registry", runtimeCommands: {}});
      await registry.add({sourcePath: process.argv[1] + "/example", move: true});
    `,
        root,
      ],
      { env: Bun.env },
    );
    expect(result.stderr.toString()).toContain("staging failure");
    expect(await readFile(join(source, "main.ts"), "utf8")).toBe("original");
    expect((await stat(source)).mode & 0o777).toBe(0o755);
    expect(await readdir(join(root, "registry"))).toEqual([]);
  });

  test("requires an entrypoint for ambiguous directories", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "ambiguous");
    await mkdir(sourcePath);
    await writeFile(join(sourcePath, "one.ts"), "");
    await writeFile(join(sourcePath, "two.py"), "");
    const service = createService(join(root, "registry"));

    await expect(service.add({ sourcePath })).rejects.toThrow(
      "multiple possible entrypoints",
    );
    const result = await service.add({
      sourcePath,
      entrypoint: "two.py",
    });
    expect(result.script.runtime).toBe("python3");
  });

  test("detects extensionless shebang scripts", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "daily-news");
    await writeFile(sourcePath, "#!/usr/bin/env bash\nprintf 'news\\n'\n");
    const service = createService(join(root, "registry"));

    const result = await service.add({ sourcePath });

    expect(result.script.runtime).toBe("bash");
    expect(result.script.entrypoint).toBe("daily-news");
  });

  test("rejects duplicates, unsafe names, and sources inside the registry", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "safe.ts");
    const registryDir = join(root, "registry");
    await writeFile(sourcePath, "");
    const service = createService(registryDir);
    await service.add({ sourcePath });

    await expect(service.add({ sourcePath })).rejects.toThrow(
      "already registered",
    );
    await expect(
      service.add({ sourcePath, name: "../unsafe" }),
    ).rejects.toThrow("lowercase slug");
    await expect(
      service.add({
        sourcePath: join(registryDir, "safe", "safe.ts"),
        name: "nested",
      }),
    ).rejects.toThrow("outside the managed registry");
  });

  test("rejects reserved manifest sources and canonical registry aliases", async () => {
    const root = await makeTemporaryDirectory();
    const registryDir = join(root, "registry");
    const service = createService(registryDir);
    const manifestSource = join(root, "script.json");
    await writeFile(manifestSource, "{}\n");
    await expect(service.add({ sourcePath: manifestSource })).rejects.toThrow(
      "reserved for registry metadata",
    );
    const mixedCaseManifest = join(root, "Script.JSON");
    await writeFile(mixedCaseManifest, "{}\n");
    await expect(
      service.add({ sourcePath: mixedCaseManifest, runtime: "bun" }),
    ).rejects.toThrow("reserved for registry metadata");

    await mkdir(registryDir);
    await writeFile(join(registryDir, "inside.ts"), "");
    const alias = join(root, "registry-alias");
    await symlink(registryDir, alias);
    await expect(
      service.add({ sourcePath: join(alias, "inside.ts"), name: "inside" }),
    ).rejects.toThrow("outside the managed registry");
  });

  test("rejects symlinks without leaving a registered package", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "package");
    const registryDir = join(root, "registry");
    await mkdir(sourcePath);
    await writeFile(join(sourcePath, "main.ts"), "");
    await symlink(join(sourcePath, "main.ts"), join(sourcePath, "linked.ts"));
    const service = createService(registryDir);

    await expect(service.add({ sourcePath })).rejects.toThrow("symbolic link");
    expect(await Bun.file(join(registryDir, "package")).exists()).toBe(false);
  });

  test("validates manifests and entrypoints before use", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "safe.ts");
    const registryDir = join(root, "registry");
    await writeFile(sourcePath, "");
    const service = createService(registryDir);
    const result = await service.add({ sourcePath });
    const manifestPath = join(result.script.packagePath, "script.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

    await writeFile(
      manifestPath,
      JSON.stringify({ ...manifest, entrypoint: "../outside.ts" }),
    );
    await expect(service.get("safe")).rejects.toThrow("stay inside");

    await writeFile(
      manifestPath,
      JSON.stringify({ ...manifest, environment: { SECRET: "value" } }),
    );
    await expect(service.get("safe")).rejects.toThrow("unsupported fields");

    await writeFile(manifestPath, JSON.stringify(manifest));
    await symlink(
      join(result.script.packagePath, "safe.ts"),
      join(result.script.packagePath, "helper-link.ts"),
    );
    await expect(service.get("safe")).rejects.toThrow(
      "contains a symbolic link",
    );
  });

  test("sorts registered scripts and rejects unsafe registry entries", async () => {
    const root = await makeTemporaryDirectory();
    const registryDir = join(root, "registry");
    const service = createService(registryDir);
    for (const name of ["zeta.ts", "alpha.ts"]) {
      const path = join(root, name);
      await writeFile(path, "");
      await service.add({ sourcePath: path });
    }
    expect((await service.list()).map((script) => script.name)).toEqual([
      "alpha",
      "zeta",
    ]);

    await writeFile(join(registryDir, "unexpected.txt"), "unsafe");
    await expect(service.list()).rejects.toThrow("unsafe entry");
  });

  test("copies readable read-only directories and moves a read-only package root", async () => {
    const root = await makeTemporaryDirectory();
    const registryDir = join(root, "registry");
    const sourcePath = join(root, "read-only-copy");
    const nestedPath = join(sourcePath, "nested");
    await mkdir(nestedPath, { recursive: true });
    await writeFile(join(sourcePath, "main.py"), "print('ok')\n");
    await writeFile(join(nestedPath, "data.txt"), "data\n");
    await chmod(nestedPath, 0o555);
    const service = createService(registryDir);

    const copied = await service.add({ sourcePath });
    expect(
      await Bun.file(
        join(copied.script.packagePath, "nested", "data.txt"),
      ).text(),
    ).toBe("data\n");
    await chmod(nestedPath, 0o755);

    const movePath = join(root, "read-only-move");
    await mkdir(movePath);
    await writeFile(join(movePath, "main.sh"), "printf 'ok\\n'\n");
    await chmod(movePath, 0o555);
    const moved = await service.add({ sourcePath: movePath, move: true });
    expect(moved.sourceRemoved).toBe(true);
    expect(await Bun.file(movePath).exists()).toBe(false);
    await service.remove(copied.script.name);
    await service.remove(moved.script.name);
  });
});

type ProcessCall = {
  command: string;
  args: readonly string[];
  options?: RunProcessOptions;
};

function createService(
  rootDir: string,
  processCalls: ProcessCall[] = [],
): ScriptRegistryService {
  const config: ScriptRegistryConfig = {
    rootDir,
    runtimeCommands: {
      bun: "bun-test",
      python3: "python-test",
      bash: "bash-test",
    },
  };
  return new ScriptRegistryService(
    config,
    async (command, args, options): Promise<ProcessResult> => {
      processCalls.push({ command, args: [...args], options });
      return {
        command,
        args,
        exitCode: 0,
        stdout: "",
        stderr: "",
        durationMs: 1,
        timedOut: false,
      };
    },
  );
}

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-script-registry-test-"));
  temporaryDirectories.push(path);
  return path;
}
