import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export type InstallationEnvironment = Record<string, string | undefined>;

export type UserInstallationManifest = {
  schemaVersion: 1;
  method: "blip-user-install";
  binaryPath: string;
  completionPaths: string[];
};

export type UserInstallationPaths = {
  binaryPath: string;
  manifestPath: string;
  knownCompletionPaths: readonly string[];
};

export type UserInstallationResult = {
  binaryPath: string;
  manifestPath: string;
};

export type UserUninstallationResult = {
  removedPaths: string[];
};

export function createUserInstallationPaths(
  environment: InstallationEnvironment = Bun.env,
): UserInstallationPaths {
  const home = resolve(environment.HOME?.trim() || homedir());
  const configHome = resolve(
    environment.XDG_CONFIG_HOME?.trim() || join(home, ".config"),
  );
  const dataHome = resolve(
    environment.XDG_DATA_HOME?.trim() || join(home, ".local", "share"),
  );
  const stateHome = resolve(
    environment.XDG_STATE_HOME?.trim() || join(home, ".local", "state"),
  );

  return {
    binaryPath: join(home, ".local", "bin", "blip"),
    manifestPath: join(stateHome, "blip", "install.json"),
    knownCompletionPaths: [
      join(configHome, "fish", "completions", "blip.fish"),
      join(dataHome, "bash-completion", "completions", "blip"),
      join(dataHome, "zsh", "site-functions", "_blip"),
    ],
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
    schemaVersion: 1,
    method: "blip-user-install",
    binaryPath: paths.binaryPath,
    completionPaths: existing?.completionPaths ?? [],
  };

  await mkdir(dirname(paths.binaryPath), { recursive: true });
  await copyFile(source, paths.binaryPath);
  await chmod(paths.binaryPath, 0o755);
  await writeManifest(paths.manifestPath, manifest);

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

export async function uninstallUserInstallation(
  environment: InstallationEnvironment = Bun.env,
  executablePath: string = process.execPath,
): Promise<UserUninstallationResult> {
  const paths = createUserInstallationPaths(environment);
  let manifest = await readUserInstallationManifest(environment);

  if (!manifest && resolve(executablePath) === paths.binaryPath) {
    manifest = {
      schemaVersion: 1,
      method: "blip-user-install",
      binaryPath: paths.binaryPath,
      completionPaths: [],
    };
  }

  if (!manifest) {
    throw new Error("Blip user installation was not found");
  }

  const removedPaths: string[] = [];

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
    record.schemaVersion !== 1 ||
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

  return {
    schemaVersion: 1,
    method: "blip-user-install",
    binaryPath: paths.binaryPath,
    completionPaths,
  };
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
    await rename(temporaryPath, manifestPath);
    await chmod(manifestPath, 0o600);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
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
