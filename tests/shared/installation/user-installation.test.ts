import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  createUserInstallationPaths,
  installUserBinary,
  recordInstalledCompletion,
  uninstallUserInstallation,
  type InstallationEnvironment,
} from "@src/shared/installation/user-installation.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("user installation", () => {
  test("installs a binary and removes owned files while preserving data", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);
    const completionPath = paths.knownCompletionPaths[0]!;
    const configPath = join(environment.XDG_CONFIG_HOME!, "blip", ".env");
    const databasePath = join(
      environment.XDG_DATA_HOME!,
      "blip",
      "blip.sqlite",
    );

    await writeFixture(sourcePath, "compiled blip");
    const installed = await installUserBinary(sourcePath, environment);

    expect(installed).toEqual({
      binaryPath: paths.binaryPath,
      manifestPath: paths.manifestPath,
    });
    expect(await readFile(paths.binaryPath, "utf8")).toBe("compiled blip");
    expect((await stat(paths.binaryPath)).mode & 0o777).toBe(0o755);

    await writeFixture(completionPath, "complete -c blip");
    await recordInstalledCompletion(completionPath, environment);
    await writeFixture(configPath, "BLIP_EXA_API_KEY=secret");
    await writeFixture(databasePath, "database");

    const result = await uninstallUserInstallation(environment, "/usr/bin/bun");

    expect(result.removedPaths).toEqual([
      completionPath,
      paths.binaryPath,
      paths.manifestPath,
    ]);
    expect(await exists(completionPath)).toBe(false);
    expect(await exists(paths.binaryPath)).toBe(false);
    expect(await exists(paths.manifestPath)).toBe(false);
    expect(await readFile(configPath, "utf8")).toBe("BLIP_EXA_API_KEY=secret");
    expect(await readFile(databasePath, "utf8")).toBe("database");
  });

  test("rejects manifest paths that are not owned completion locations", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);
    const unrelatedPath = join(root, "keep.txt");

    await writeFixture(sourcePath, "compiled blip");
    await installUserBinary(sourcePath, environment);
    await writeFixture(unrelatedPath, "keep");
    await writeFile(
      paths.manifestPath,
      `${JSON.stringify({
        schemaVersion: 1,
        method: "blip-user-install",
        binaryPath: paths.binaryPath,
        completionPaths: [unrelatedPath],
      })}\n`,
    );

    await expect(
      uninstallUserInstallation(environment, "/usr/bin/bun"),
    ).rejects.toThrow("installation manifest contains an unsafe path");
    expect(await readFile(unrelatedPath, "utf8")).toBe("keep");
    expect(await exists(paths.binaryPath)).toBe(true);
  });

  test("supports self-removal for an older install without a manifest", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const paths = createUserInstallationPaths(environment);

    await writeFixture(paths.binaryPath, "legacy blip");

    const result = await uninstallUserInstallation(
      environment,
      paths.binaryPath,
    );

    expect(result.removedPaths).toEqual([paths.binaryPath]);
    expect(await exists(paths.binaryPath)).toBe(false);
  });
});

function createEnvironment(root: string): InstallationEnvironment {
  return {
    HOME: join(root, "home"),
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_DATA_HOME: join(root, "data"),
    XDG_STATE_HOME: join(root, "state"),
  };
}

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-installation-"));
  temporaryDirectories.push(directory);
  return directory;
}

async function writeFixture(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }

    throw error;
  }
}
