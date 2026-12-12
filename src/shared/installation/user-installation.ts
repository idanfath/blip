import {
  chmod,
  copyFile,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { readPathMetadata } from "@src/shared/files/commit-staged-files.ts";
import { resolveHome, resolveXdgHome } from "@src/shared/files/xdg-home.ts";

export type InstallationEnvironment = Record<string, string | undefined>;

export const skillTargets = ["agents"] as const;
export type SkillTarget = (typeof skillTargets)[number];

export type UserSkillInstallation = {
  target: SkillTarget;
  path: string;
  contentHash: string;
};

export type UserInstallationManifest = {
  schemaVersion: 2;
  method: "blip-user-install";
  binaryPath: string;
  completionPaths: string[];
  skillInstallations: UserSkillInstallation[];
};

export type UserSkillTargetPaths = {
  rootPath: string;
  skillsPath: string;
  skillPath: string;
};

export type UserInstallationPaths = {
  binaryPath: string;
  manifestPath: string;
  knownCompletionPaths: readonly string[];
  skillTargets: Record<SkillTarget, UserSkillTargetPaths>;
};

export type UserInstallationResult = {
  binaryPath: string;
  manifestPath: string;
};

export type UserUninstallationResult = {
  removedPaths: string[];
};

export type UserSkillInstallationResult = {
  path: string;
  action: "installed" | "updated" | "unchanged";
};

export type UserSkillUninstallationResult = {
  removedPaths: string[];
  preservedPaths: string[];
};

export type DetectedSkillTarget = {
  name: SkillTarget;
  label: string;
  path: string;
};

export function createUserInstallationPaths(
  environment: InstallationEnvironment = Bun.env,
): UserInstallationPaths {
  const home = resolveHome(environment);
  const configHome = resolveXdgHome(environment, "XDG_CONFIG_HOME");
  const dataHome = resolveXdgHome(environment, "XDG_DATA_HOME");
  const stateHome = resolveXdgHome(environment, "XDG_STATE_HOME");

  return {
    binaryPath: join(home, ".local", "bin", "blip"),
    manifestPath: join(stateHome, "blip", "install.json"),
    knownCompletionPaths: [
      join(configHome, "fish", "completions", "blip.fish"),
      join(dataHome, "bash-completion", "completions", "blip"),
      join(dataHome, "zsh", "site-functions", "_blip"),
    ],
    skillTargets: {
      agents: {
        rootPath: join(home, ".agents"),
        skillsPath: join(home, ".agents", "skills"),
        skillPath: join(home, ".agents", "skills", "blip", "SKILL.md"),
      },
    },
  };
}

export async function installUserBinary(
  sourcePath: string,
  environment: InstallationEnvironment = Bun.env,
): Promise<UserInstallationResult> {
  const source = resolve(sourcePath);
  const sourceStats = await readStats(source);

  if (!sourceStats?.isFile()) {
    throw new Error(`compiled Blip binary was not found: ${source}`);
  }

  const paths = createUserInstallationPaths(environment);
  const existing = await readUserInstallationManifest(environment);
  const manifest: UserInstallationManifest = {
    schemaVersion: 2,
    method: "blip-user-install",
    binaryPath: paths.binaryPath,
    completionPaths: existing?.completionPaths ?? [],
    skillInstallations: existing?.skillInstallations ?? [],
  };

  await mkdir(dirname(paths.binaryPath), { recursive: true });
  const destination = await readPathMetadata(paths.binaryPath);
  if (destination && (!existing || !destination.isFile())) {
    throw new Error(
      `refusing to replace unmanaged binary: ${paths.binaryPath}`,
    );
  }
  const staging = await mkdtemp(
    join(dirname(paths.binaryPath), ".blip-stage-"),
  );
  try {
    const staged = join(staging, "blip");
    await copyFile(source, staged);
    await chmod(staged, 0o755);
    if (!existing) await writeManifest(paths.manifestPath, manifest);
    try {
      if (destination) await rename(staged, paths.binaryPath);
      else await link(staged, paths.binaryPath);
    } catch (error) {
      if (!existing) await rm(paths.manifestPath, { force: true });
      throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  return {
    binaryPath: paths.binaryPath,
    manifestPath: paths.manifestPath,
  };
}

export async function recordInstalledCompletion(
  completionPath: string,
  environment: InstallationEnvironment = Bun.env,
): Promise<void> {
  const paths = createUserInstallationPaths(environment);
  const resolvedPath = resolve(completionPath);

  if (!paths.knownCompletionPaths.includes(resolvedPath)) {
    throw new Error(`unsupported Blip completion path: ${resolvedPath}`);
  }

  const manifest = await readUserInstallationManifest(environment);

  if (!manifest) {
    throw new Error("Blip user installation was not found");
  }

  if (!manifest.completionPaths.includes(resolvedPath)) {
    manifest.completionPaths.push(resolvedPath);
  }

  await writeManifest(paths.manifestPath, manifest);
}

export async function detectUserSkillTargets(
  environment: InstallationEnvironment = Bun.env,
): Promise<DetectedSkillTarget[]> {
  const paths = createUserInstallationPaths(environment);
  const target = paths.skillTargets.agents;
  const targetStats = await readStats(target.rootPath);
  const skillsStats = await readStats(target.skillsPath);

  if (
    !targetStats?.isDirectory() ||
    (skillsStats !== undefined && !skillsStats.isDirectory())
  ) {
    return [];
  }

  return [{ name: "agents", label: "Agent Skills", path: target.skillsPath }];
}

export async function readInstalledUserSkillTargets(
  environment: InstallationEnvironment = Bun.env,
): Promise<SkillTarget[]> {
  const manifest = await readUserInstallationManifest(environment);

  if (!manifest) {
    return [];
  }

  return skillTargets.filter((target) =>
    manifest.skillInstallations.some(
      (installation) => installation.target === target,
    ),
  );
}

export async function installUserSkill(
  content: string,
  target: SkillTarget,
  options: {
    force?: boolean;
    environment?: InstallationEnvironment;
  } = {},
): Promise<UserSkillInstallationResult> {
  if (!content.trim()) {
    throw new Error("bundled Blip skill is empty");
  }

  const environment = options.environment ?? Bun.env;
  const paths = createUserInstallationPaths(environment);
  const targetPaths = paths.skillTargets[target];
  const targetStats = await readStats(targetPaths.rootPath);
  const skillsStats = await readStats(targetPaths.skillsPath);

  if (!targetStats?.isDirectory()) {
    throw new Error(
      `supported skill target was not found: ${targetPaths.rootPath}`,
    );
  }

  if (skillsStats !== undefined && !skillsStats.isDirectory()) {
    throw new Error(
      `skill target path is not a directory: ${targetPaths.skillsPath}`,
    );
  }

  const manifest = await readUserInstallationManifest(environment);

  if (!manifest) {
    throw new Error("Blip user installation was not found");
  }

  const existingInstallation = manifest.skillInstallations.find(
    (installation) => installation.path === targetPaths.skillPath,
  );
  const existingContent = await readOptionalFile(targetPaths.skillPath);
  const contentHash = hashContent(content);

  if (existingContent !== undefined) {
    const existingHash = hashContent(existingContent);

    if (existingHash === contentHash) {
      if (!existingInstallation && !options.force) {
        throw new Error(
          `skill file already exists and is not owned by this Blip installation: ${targetPaths.skillPath}`,
        );
      }

      upsertSkillInstallation(manifest, {
        target,
        path: targetPaths.skillPath,
        contentHash,
      });
      await writeManifest(paths.manifestPath, manifest);
      return { path: targetPaths.skillPath, action: "unchanged" };
    }

    const isUnmodifiedOwnedFile =
      existingInstallation?.contentHash === existingHash;

    if (!options.force && !isUnmodifiedOwnedFile) {
      throw new Error(
        `skill file already exists and is not owned by this Blip installation: ${targetPaths.skillPath}`,
      );
    }
  }

  await writeTextFile(targetPaths.skillPath, content);
  upsertSkillInstallation(manifest, {
    target,
    path: targetPaths.skillPath,
    contentHash,
  });

  try {
    await writeManifest(paths.manifestPath, manifest);
  } catch (error) {
    if (existingContent === undefined) {
      await rm(targetPaths.skillPath, { force: true });
      await removeEmptyDirectory(dirname(targetPaths.skillPath));
    } else {
      await writeTextFile(targetPaths.skillPath, existingContent);
    }

    throw error;
  }

  return {
    path: targetPaths.skillPath,
    action: existingContent === undefined ? "installed" : "updated",
  };
}

export async function uninstallUserSkill(
  target: SkillTarget,
  options: {
    force?: boolean;
    environment?: InstallationEnvironment;
  } = {},
): Promise<UserSkillUninstallationResult> {
  const environment = options.environment ?? Bun.env;
  const paths = createUserInstallationPaths(environment);
  const manifest = await readUserInstallationManifest(environment);

  if (!manifest) {
    throw new Error("Blip user installation was not found");
  }

  const removedPaths: string[] = [];
  const preservedPaths: string[] = [];
  const remainingInstallations: UserSkillInstallation[] = [];

  for (const installation of manifest.skillInstallations) {
    if (installation.target !== target) {
      remainingInstallations.push(installation);
      continue;
    }

    const content = await readOptionalFile(installation.path);

    if (
      content !== undefined &&
      !options.force &&
      hashContent(content) !== installation.contentHash
    ) {
      preservedPaths.push(installation.path);
      remainingInstallations.push(installation);
      continue;
    }

    if (content !== undefined) {
      await rm(installation.path, { force: true });
      removedPaths.push(installation.path);
      await removeEmptyDirectory(dirname(installation.path));
    }
  }

  manifest.skillInstallations = remainingInstallations;
  await writeManifest(paths.manifestPath, manifest);

  return { removedPaths, preservedPaths };
}

export async function uninstallUserInstallation(
  environment: InstallationEnvironment = Bun.env,
  executablePath: string = process.execPath,
): Promise<UserUninstallationResult> {
  const paths = createUserInstallationPaths(environment);
  let manifest = await readUserInstallationManifest(environment);

  if (!manifest && resolve(executablePath) === paths.binaryPath) {
    manifest = {
      schemaVersion: 2,
      method: "blip-user-install",
      binaryPath: paths.binaryPath,
      completionPaths: [],
      skillInstallations: [],
    };
  }

  if (!manifest) {
    throw new Error("Blip user installation was not found");
  }

  const removedPaths: string[] = [];

  for (const installation of manifest.skillInstallations) {
    if (await pathExists(installation.path)) {
      await rm(installation.path, { force: true });
      removedPaths.push(installation.path);
      await removeEmptyDirectory(dirname(installation.path));
    }
  }

  for (const completionPath of manifest.completionPaths) {
    if (await pathExists(completionPath)) {
      await rm(completionPath, { force: true });
      removedPaths.push(completionPath);
    }
  }

  if (await pathExists(manifest.binaryPath)) {
    await rm(manifest.binaryPath, { force: true });
    removedPaths.push(manifest.binaryPath);
  }

  if (await pathExists(paths.manifestPath)) {
    await rm(paths.manifestPath, { force: true });
    removedPaths.push(paths.manifestPath);
  }

  try {
    await rmdir(dirname(paths.manifestPath));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code !== "ENOENT" && code !== "ENOTEMPTY") {
      throw error;
    }
  }

  return { removedPaths };
}

export async function readUserInstallationManifest(
  environment: InstallationEnvironment = Bun.env,
): Promise<UserInstallationManifest | undefined> {
  const paths = createUserInstallationPaths(environment);
  let contents: string;

  try {
    contents = await readFile(paths.manifestPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }

  let value: unknown;

  try {
    value = JSON.parse(contents);
  } catch {
    throw new Error("Blip installation manifest contains invalid JSON");
  }

  return validateManifest(value, paths);
}

function validateManifest(
  value: unknown,
  paths: UserInstallationPaths,
): UserInstallationManifest {
  if (typeof value !== "object" || value === null) {
    throw new Error("Blip installation manifest is invalid");
  }

  const record = value as Record<string, unknown>;

  if (
    (record.schemaVersion !== 1 && record.schemaVersion !== 2) ||
    record.method !== "blip-user-install" ||
    record.binaryPath !== paths.binaryPath ||
    !Array.isArray(record.completionPaths)
  ) {
    throw new Error("Blip installation manifest is invalid");
  }

  const completionPaths: string[] = [];

  for (const value of record.completionPaths) {
    if (
      typeof value !== "string" ||
      !paths.knownCompletionPaths.includes(value)
    ) {
      throw new Error("Blip installation manifest contains an unsafe path");
    }

    if (!completionPaths.includes(value)) {
      completionPaths.push(value);
    }
  }

  const skillInstallations = validateSkillInstallations(record, paths);

  return {
    schemaVersion: 2,
    method: "blip-user-install",
    binaryPath: paths.binaryPath,
    completionPaths,
    skillInstallations,
  };
}

function validateSkillInstallations(
  record: Record<string, unknown>,
  paths: UserInstallationPaths,
): UserSkillInstallation[] {
  if (record.schemaVersion === 1) {
    return [];
  }

  if (!Array.isArray(record.skillInstallations)) {
    throw new Error("Blip installation manifest is invalid");
  }

  const installations: UserSkillInstallation[] = [];

  for (const value of record.skillInstallations) {
    if (typeof value !== "object" || value === null) {
      throw new Error("Blip installation manifest contains an unsafe path");
    }

    const installation = value as Record<string, unknown>;
    const target = installation.target;
    const path = installation.path;
    const contentHash = installation.contentHash;

    if (
      target !== "agents" ||
      path !== paths.skillTargets.agents.skillPath ||
      typeof contentHash !== "string" ||
      !/^[a-f0-9]{64}$/.test(contentHash)
    ) {
      throw new Error("Blip installation manifest contains an unsafe path");
    }

    if (!installations.some((entry) => entry.path === path)) {
      installations.push({ target, path, contentHash });
    }
  }

  return installations;
}

async function writeManifest(
  manifestPath: string,
  manifest: UserInstallationManifest,
): Promise<void> {
  await mkdir(dirname(manifestPath), { recursive: true });
  const temporaryPath = `${manifestPath}.${process.pid}.tmp`;

  try {
    await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, {
      mode: 0o600,
    });
    await chmod(temporaryPath, 0o600);
    await rename(temporaryPath, manifestPath);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

function upsertSkillInstallation(
  manifest: UserInstallationManifest,
  installation: UserSkillInstallation,
): void {
  manifest.skillInstallations = manifest.skillInstallations.filter(
    (existing) => existing.path !== installation.path,
  );
  manifest.skillInstallations.push(installation);
}

async function writeTextFile(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.tmp`;

  try {
    await writeFile(temporaryPath, content);
    await rename(temporaryPath, path);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

function hashContent(content: string): string {
  return new Bun.CryptoHasher("sha256").update(content).digest("hex");
}

async function readOptionalFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function removeEmptyDirectory(path: string): Promise<void> {
  try {
    await rmdir(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code !== "ENOENT" && code !== "ENOTEMPTY") {
      throw error;
    }
  }
}

async function pathExists(path: string): Promise<boolean> {
  return (await readStats(path)) !== undefined;
}

async function readStats(path: string) {
  try {
    return await stat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}
