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
  detectUserSkillTargets,
  installUserBinary,
  installUserSkill,
  readUserInstallationManifest,
  recordInstalledCompletion,
  uninstallUserSkill,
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
  test("uses the supplied home when XDG installation paths are relative", () => {
    const home = "/home/tester";
    const paths = createUserInstallationPaths({
      HOME: home,
      XDG_CONFIG_HOME: "relative-config",
      XDG_DATA_HOME: "relative-data",
      XDG_STATE_HOME: "relative-state",
    });

    expect(paths.manifestPath).toBe(
      join(home, ".local/state/blip/install.json"),
    );
    expect(paths.knownCompletionPaths).toEqual([
      join(home, ".config/fish/completions/blip.fish"),
      join(home, ".local/share/bash-completion/completions/blip"),
      join(home, ".local/share/zsh/site-functions/_blip"),
    ]);
  });

  test("installs a binary and removes owned files while preserving data", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);
    const completionPath = paths.knownCompletionPaths[0];
    if (!completionPath) throw new Error("expected a shell completion path");
    const configPath = join(environment.XDG_CONFIG_HOME, "blip", ".env");
    const databasePath = join(environment.XDG_DATA_HOME, "blip", "blip.sqlite");
    const skillPath = paths.skillTargets.agents.skillPath;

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
    await mkdir(paths.skillTargets.agents.rootPath, { recursive: true });
    await installUserSkill("# Blip\n", "agents", { environment });

    await writeFixture(sourcePath, "new binary");
    await installUserBinary(sourcePath, environment);
    expect(await readFile(paths.binaryPath, "utf8")).toBe("new binary");

    const result = await uninstallUserInstallation(environment, "/usr/bin/bun");

    expect(result.removedPaths).toEqual([
      skillPath,
      completionPath,
      paths.binaryPath,
      paths.manifestPath,
    ]);
    expect(await exists(completionPath)).toBe(false);
    expect(await exists(skillPath)).toBe(false);
    expect(await exists(paths.binaryPath)).toBe(false);
    expect(await exists(paths.manifestPath)).toBe(false);
    expect(await readFile(configPath, "utf8")).toBe("BLIP_EXA_API_KEY=secret");
    expect(await readFile(databasePath, "utf8")).toBe("database");
  });

  test("preserves unmanaged binaries", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const paths = createUserInstallationPaths(environment);
    const source = join(root, "new");
    await writeFixture(source, "new");
    await writeFixture(paths.binaryPath, "unmanaged");
    await expect(installUserBinary(source, environment)).rejects.toThrow(
      "unmanaged binary",
    );
    expect(await readFile(paths.binaryPath, "utf8")).toBe("unmanaged");
    expect(await exists(paths.manifestPath)).toBe(false);
  });

  test("detects supported targets and preserves modified skills", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);
    const skillPath = paths.skillTargets.agents.skillPath;

    await writeFixture(sourcePath, "compiled blip");
    await installUserBinary(sourcePath, environment);
    expect(await detectUserSkillTargets(environment)).toEqual([]);

    await mkdir(paths.skillTargets.agents.rootPath, { recursive: true });
    expect(await detectUserSkillTargets(environment)).toEqual([
      {
        name: "agents",
        label: "Agent Skills",
        path: paths.skillTargets.agents.skillsPath,
      },
    ]);

    expect(
      await installUserSkill("# Blip\n", "agents", { environment }),
    ).toEqual({ path: skillPath, action: "installed" });
    await writeFile(skillPath, "# Customized Blip\n");

    expect(await uninstallUserSkill("agents", { environment })).toEqual({
      removedPaths: [],
      preservedPaths: [skillPath],
    });
    expect(await readFile(skillPath, "utf8")).toBe("# Customized Blip\n");

    expect(
      await uninstallUserSkill("agents", { environment, force: true }),
    ).toEqual({ removedPaths: [skillPath], preservedPaths: [] });
    expect(await exists(skillPath)).toBe(false);
    expect(
      (await readUserInstallationManifest(environment))?.skillInstallations,
    ).toEqual([]);
  });

  test("does not adopt an existing skill file without force", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);
    const skillPath = paths.skillTargets.agents.skillPath;

    await writeFixture(sourcePath, "compiled blip");
    await installUserBinary(sourcePath, environment);
    await writeFixture(skillPath, "# Blip\n");

    await expect(
      installUserSkill("# Blip\n", "agents", { environment }),
    ).rejects.toThrow("is not owned by this Blip installation");
    expect(await readFile(skillPath, "utf8")).toBe("# Blip\n");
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

  test("rejects manifest paths outside supported skill targets", async () => {
    const root = await createTemporaryDirectory();
    const environment = createEnvironment(root);
    const sourcePath = join(root, "dist", "blip");
    const paths = createUserInstallationPaths(environment);

    await writeFixture(sourcePath, "compiled blip");
    await installUserBinary(sourcePath, environment);
    await writeFile(
      paths.manifestPath,
      `${JSON.stringify({
        schemaVersion: 2,
        method: "blip-user-install",
        binaryPath: paths.binaryPath,
        completionPaths: [],
        skillInstallations: [
          {
            target: "agents",
            path: join(root, "unrelated", "SKILL.md"),
            contentHash: "0".repeat(64),
          },
        ],
      })}\n`,
    );

    await expect(readUserInstallationManifest(environment)).rejects.toThrow(
      "installation manifest contains an unsafe path",
    );
  });
});

function createEnvironment(root: string) {
  return {
    HOME: join(root, "home"),
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_DATA_HOME: join(root, "data"),
    XDG_STATE_HOME: join(root, "state"),
  } satisfies InstallationEnvironment;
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
