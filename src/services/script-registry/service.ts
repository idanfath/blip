import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import type { Stats } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

import { runProcess } from "@src/shared/process/run-process.ts";
import type {
  ProcessResult,
  RunProcessOptions,
} from "@src/shared/process/types.ts";

import {
  createDefaultScriptRegistryConfig,
  type ScriptRegistryConfig,
} from "./config.ts";
import {
  scriptRuntimes,
  type AddScriptInput,
  type AddScriptResult,
  type RegisteredScript,
  type RemoveScriptResult,
  type RunScriptResult,
  type ScriptManifest,
  type ScriptRuntime,
} from "./types.ts";

type ProcessRunner = (
  command: string,
  args: readonly string[],
  options?: RunProcessOptions,
) => Promise<ProcessResult>;

const manifestName = "script.json";
const scriptNamePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class ScriptRegistryService {
  readonly config: ScriptRegistryConfig;

  constructor(
    config: ScriptRegistryConfig = createDefaultScriptRegistryConfig(),
    private readonly processRunner: ProcessRunner = runProcess,
  ) {
    this.config = {
      ...config,
      rootDir: resolve(config.rootDir),
      runtimeCommands: { ...config.runtimeCommands },
    };
  }

  async add(input: AddScriptInput): Promise<AddScriptResult> {
    const sourcePath = resolveRequiredPath(input.sourcePath, "script source");
    const sourceStats = await readRequiredStats(sourcePath, "script source");
    assertSupportedSource(sourceStats);
    if (
      sourceStats.isFile() &&
      basename(sourcePath).toLowerCase() === manifestName
    ) {
      throw new TypeError(`${manifestName} is reserved for registry metadata`);
    }
    const canonicalSource = await realpath(sourcePath);
    const canonicalRoot = await canonicalizeProspectivePath(
      this.config.rootDir,
    );
    assertSeparateFromRegistry(
      canonicalSource,
      canonicalRoot,
      sourceStats.isDirectory(),
    );
    await validateSourceTree(sourcePath);

    const name = input.name
      ? validateScriptName(input.name)
      : deriveScriptName(sourcePath);
    await ensureRegistryRoot(this.config.rootDir);
    const packagePath = join(this.config.rootDir, name);
    if (await readStats(packagePath)) {
      throw new Error(`script is already registered: ${name}`);
    }

    const entrypoint = await resolveSourceEntrypoint(
      sourcePath,
      sourceStats,
      input.entrypoint,
      input.runtime,
    );
    const sourceEntrypointPath = sourceStats.isFile()
      ? sourcePath
      : join(sourcePath, ...entrypoint.split("/"));
    const runtime =
      input.runtime ?? (await detectRuntime(sourceEntrypointPath));
    if (!runtime) {
      throw new TypeError(
        "script runtime could not be detected; use --runtime bun, python3, or bash",
      );
    }

    const manifest = createManifest(input, name, entrypoint, runtime);
    const stagingPath = join(
      this.config.rootDir,
      `.register-${name}-${randomUUID()}`,
    );

    if (input.move) {
      await registerByMove(
        sourcePath,
        sourceStats,
        stagingPath,
        packagePath,
        manifest,
      );
    } else {
      await registerByCopy(
        sourcePath,
        sourceStats,
        stagingPath,
        packagePath,
        manifest,
      );
    }

    return {
      script: await readRegisteredPackage(packagePath, name),
      sourceRemoved: Boolean(input.move),
    };
  }

  async list(): Promise<RegisteredScript[]> {
    const rootStats = await readStats(this.config.rootDir);
    if (!rootStats) return [];
    if (!rootStats.isDirectory() || rootStats.isSymbolicLink()) {
      throw new Error(
        `script registry is not a safe directory: ${this.config.rootDir}`,
      );
    }

    const entries = await readdir(this.config.rootDir, { withFileTypes: true });
    const scripts: RegisteredScript[] = [];

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (!entry.isDirectory() || entry.isSymbolicLink()) {
        throw new Error(
          `script registry contains an unsafe entry: ${entry.name}`,
        );
      }
      const name = validateScriptName(entry.name);
      scripts.push(
        await readRegisteredPackage(join(this.config.rootDir, name), name),
      );
    }

    return scripts.sort((left, right) => left.name.localeCompare(right.name));
  }

  async get(name: string): Promise<RegisteredScript> {
    const normalized = validateScriptName(name);
    await assertExistingRegistryRoot(this.config.rootDir);
    return readRegisteredPackage(
      join(this.config.rootDir, normalized),
      normalized,
    );
  }

  async remove(name: string): Promise<RemoveScriptResult> {
    const script = await this.get(name);
    const packageStats = await lstat(script.packagePath);
    const removalPath = join(
      this.config.rootDir,
      `.remove-${script.name}-${randomUUID()}`,
    );
    await rename(script.packagePath, removalPath);
    const movedStats = await lstat(removalPath);
    if (!sameIdentity(packageStats, movedStats)) {
      try {
        await rename(removalPath, script.packagePath);
      } catch (rollbackError) {
        throw new AggregateError(
          [
            new Error(
              `registered script changed during removal: ${script.name}`,
            ),
            rollbackError,
          ],
          `script removal failed and rollback failed: ${script.name}`,
        );
      }
      throw new Error(
        `registered script changed during removal: ${script.name}`,
      );
    }
    try {
      await readRegisteredPackage(removalPath, script.name);
      await makeDirectoriesOwnerAccessible(removalPath);
      await rm(removalPath, { recursive: true });
    } catch (error) {
      try {
        await rename(removalPath, script.packagePath);
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `script removal failed and rollback failed: ${script.name}`,
        );
      }
      throw error;
    }
    return { name: script.name, packagePath: script.packagePath };
  }

  async run(name: string, args: readonly string[]): Promise<RunScriptResult> {
    const script = await this.get(name);
    const command = this.config.runtimeCommands[script.runtime];
    const result = await this.processRunner(
      command,
      [script.entrypointPath, ...args],
      {
        cwd: script.packagePath,
        stdio: "inherit",
      },
    );
    return { ...result, script };
  }
}

async function registerByCopy(
  sourcePath: string,
  sourceStats: Stats,
  stagingPath: string,
  packagePath: string,
  manifest: ScriptManifest,
): Promise<void> {
  try {
    await mkdir(stagingPath, { mode: 0o700 });
    if (sourceStats.isFile()) {
      await copyRegularFile(
        sourcePath,
        join(stagingPath, basename(sourcePath)),
        sourceStats,
      );
    } else {
      await copyDirectoryContents(sourcePath, stagingPath);
      await assertSourceUnchanged(sourcePath, sourceStats);
    }
    await writeManifest(stagingPath, manifest);
    await readRegisteredPackage(stagingPath, manifest.name);
    if (await readStats(packagePath)) {
      throw new Error(`script is already registered: ${manifest.name}`);
    }
    await rename(stagingPath, packagePath);
  } catch (error) {
    await rm(stagingPath, { recursive: true, force: true });
    throw error;
  }
}

async function registerByMove(
  sourcePath: string,
  sourceStats: Stats,
  stagingPath: string,
  packagePath: string,
  manifest: ScriptManifest,
): Promise<void> {
  let relocated = false;
  let sourceModeChanged = false;
  try {
    await assertSourceUnchanged(sourcePath, sourceStats);
    if (sourceStats.isFile()) {
      await mkdir(stagingPath, { mode: 0o700 });
      await rename(sourcePath, join(stagingPath, basename(sourcePath)));
    } else {
      await chmod(sourcePath, (sourceStats.mode & 0o777) | 0o700);
      sourceModeChanged = true;
      await rename(sourcePath, stagingPath);
    }
    relocated = true;
    await writeManifest(stagingPath, manifest);
    await readRegisteredPackage(stagingPath, manifest.name);
    if (await readStats(packagePath)) {
      throw new Error(`script is already registered: ${manifest.name}`);
    }
    await rename(stagingPath, packagePath);
  } catch (error) {
    if (relocated) {
      try {
        await rm(join(stagingPath, manifestName), { force: true });
        if (sourceStats.isFile()) {
          await rename(join(stagingPath, basename(sourcePath)), sourcePath);
          await rm(stagingPath, { recursive: true, force: true });
        } else {
          await rename(stagingPath, sourcePath);
          await chmod(sourcePath, sourceStats.mode & 0o777);
        }
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `script move failed and source rollback failed: ${sourcePath}`,
        );
      }
    } else {
      if (sourceModeChanged) {
        await chmod(sourcePath, sourceStats.mode & 0o777).catch(() => {});
      }
      if (sourceStats.isFile()) {
        await rm(stagingPath, { recursive: true, force: true });
      }
    }
    if ((error as NodeJS.ErrnoException).code === "EXDEV") {
      throw new Error(
        "--move requires source and registry on the same filesystem; copy first, then remove the source manually",
      );
    }
    throw error;
  }
}

async function writeManifest(
  packagePath: string,
  manifest: ScriptManifest,
): Promise<void> {
  await writeFile(
    join(packagePath, manifestName),
    `${JSON.stringify(manifest, null, 2)}\n`,
    { mode: 0o600 },
  );
}

function createManifest(
  input: AddScriptInput,
  name: string,
  entrypoint: string,
  runtime: ScriptRuntime,
): ScriptManifest {
  const manifest: ScriptManifest = {
    schemaVersion: 1,
    name,
    title: readMetadataText(input.title ?? name, "title", 200, true),
    runtime,
    entrypoint,
  };
  const description = readMetadataText(input.description, "description", 2000);
  const usage = readMetadataText(input.usage, "usage", 500);
  const examples = (input.examples ?? []).map((value) =>
    readMetadataText(value, "example", 500, true),
  );
  if (examples.length > 20) {
    throw new TypeError("script examples must contain at most 20 values");
  }
  if (description) manifest.description = description;
  if (usage) manifest.usage = usage;
  if (examples.length > 0) manifest.examples = examples;
  return manifest;
}

async function resolveSourceEntrypoint(
  sourcePath: string,
  sourceStats: Stats,
  requested: string | undefined,
  requestedRuntime: ScriptRuntime | undefined,
): Promise<string> {
  if (sourceStats.isFile()) {
    if (requested !== undefined) {
      throw new TypeError("--entry is supported only when adding a directory");
    }
    return basename(sourcePath);
  }

  if (await readStats(join(sourcePath, manifestName))) {
    throw new Error(`script source directory already contains ${manifestName}`);
  }

  if (requested !== undefined) {
    const entrypoint = normalizeRelativePath(requested, "script entrypoint");
    const entrypointPath = join(sourcePath, ...entrypoint.split("/"));
    const stats = await readRequiredStats(entrypointPath, "script entrypoint");
    if (!stats.isFile() || stats.isSymbolicLink()) {
      throw new TypeError("script entrypoint must be a regular file");
    }
    return entrypoint;
  }

  const candidates: string[] = [];
  for (const entry of await readdir(sourcePath, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(sourcePath, entry.name);
    const runtime = await detectRuntime(path);
    if (runtime && (!requestedRuntime || runtime === requestedRuntime)) {
      candidates.push(entry.name);
    }
  }

  if (candidates.length !== 1 || !candidates[0]) {
    throw new TypeError(
      candidates.length === 0
        ? "script directory has no detectable root entrypoint; use --entry and --runtime"
        : "script directory has multiple possible entrypoints; use --entry",
    );
  }
  return candidates[0];
}

async function detectRuntime(path: string): Promise<ScriptRuntime | undefined> {
  const extension = extname(path).toLowerCase();
  if ([".ts", ".js", ".mjs", ".cjs"].includes(extension)) return "bun";
  if (extension === ".py") return "python3";
  if ([".sh", ".bash"].includes(extension)) return "bash";

  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(256);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const firstLine = buffer
      .subarray(0, bytesRead)
      .toString("utf8")
      .split("\n", 1)[0];
    if (!firstLine?.startsWith("#!")) return undefined;
    if (/\b(bun)\b/.test(firstLine)) return "bun";
    if (/\b(python3?|python)\b/.test(firstLine)) return "python3";
    if (/\b(bash|sh)\b/.test(firstLine)) return "bash";
    return undefined;
  } finally {
    await handle.close();
  }
}

async function validateSourceTree(path: string): Promise<void> {
  const stats = await lstat(path);
  if (stats.isSymbolicLink()) {
    throw new TypeError(`script source contains a symbolic link: ${path}`);
  }
  if (stats.isFile()) return;
  if (!stats.isDirectory()) {
    throw new TypeError(
      `script source contains an unsupported file type: ${path}`,
    );
  }
  for (const entry of await readdir(path)) {
    await validateSourceTree(join(path, entry));
  }
}

async function validateManagedTree(path: string, name: string): Promise<void> {
  for (const entry of await readdir(path)) {
    const entryPath = join(path, entry);
    const stats = await lstat(entryPath);
    if (stats.isSymbolicLink()) {
      throw new Error(`registered script contains a symbolic link: ${name}`);
    }
    if (stats.isDirectory()) {
      await validateManagedTree(entryPath, name);
      continue;
    }
    if (!stats.isFile()) {
      throw new Error(
        `registered script contains an unsupported file type: ${name}`,
      );
    }
  }
}

async function makeDirectoriesOwnerAccessible(path: string): Promise<void> {
  const stats = await lstat(path);
  if (!stats.isDirectory()) return;
  await chmod(path, (stats.mode & 0o777) | 0o700);
  for (const entry of await readdir(path)) {
    await makeDirectoriesOwnerAccessible(join(path, entry));
  }
}

async function copyDirectoryContents(
  sourcePath: string,
  destinationPath: string,
): Promise<void> {
  for (const entry of await readdir(sourcePath, { withFileTypes: true })) {
    const source = join(sourcePath, entry.name);
    const destination = join(destinationPath, entry.name);
    const stats = await lstat(source);
    if (stats.isSymbolicLink()) {
      throw new TypeError(`script source contains a symbolic link: ${source}`);
    }
    if (stats.isDirectory()) {
      await mkdir(destination, { mode: 0o700 });
      await copyDirectoryContents(source, destination);
      await chmod(destination, (stats.mode & 0o777) | 0o700);
      continue;
    }
    if (!stats.isFile()) {
      throw new TypeError(
        `script source contains an unsupported file type: ${source}`,
      );
    }
    await copyRegularFile(source, destination, stats);
  }
}

async function copyRegularFile(
  source: string,
  destination: string,
  expectedStats: Stats,
): Promise<void> {
  await copyFile(source, destination);
  await assertSourceUnchanged(source, expectedStats);
}

async function assertSourceUnchanged(
  path: string,
  expectedStats: Stats,
): Promise<void> {
  const currentStats = await readRequiredStats(path, "script source");
  if (
    !sameIdentity(expectedStats, currentStats) ||
    expectedStats.size !== currentStats.size ||
    expectedStats.mtimeMs !== currentStats.mtimeMs
  ) {
    throw new Error(`script source changed during registration: ${path}`);
  }
}

function sameIdentity(left: Stats, right: Stats): boolean {
  return (
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.isDirectory() === right.isDirectory() &&
    left.isFile() === right.isFile()
  );
}

async function readRegisteredPackage(
  packagePath: string,
  expectedName: string,
): Promise<RegisteredScript> {
  const packageStats = await readRequiredStats(
    packagePath,
    "registered script",
  );
  if (!packageStats.isDirectory() || packageStats.isSymbolicLink()) {
    throw new Error(
      `registered script is not a safe directory: ${expectedName}`,
    );
  }
  await validateManagedTree(packagePath, expectedName);

  const manifestPath = join(packagePath, manifestName);
  const manifestStats = await readRequiredStats(
    manifestPath,
    "script manifest",
  );
  if (!manifestStats.isFile() || manifestStats.isSymbolicLink()) {
    throw new Error(`script manifest is not a regular file: ${expectedName}`);
  }
  if (manifestStats.size > 64 * 1024) {
    throw new Error(`script manifest is too large: ${expectedName}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    throw new Error(`script manifest is invalid JSON: ${expectedName}`);
  }
  const manifest = validateManifest(parsed, expectedName);
  const entrypointPath = join(packagePath, ...manifest.entrypoint.split("/"));
  await assertSafeEntrypoint(packagePath, entrypointPath, expectedName);
  return { ...manifest, packagePath, entrypointPath };
}

function validateManifest(
  value: unknown,
  expectedName: string,
): ScriptManifest {
  if (!isRecord(value)) {
    throw new Error(`script manifest is invalid: ${expectedName}`);
  }
  const allowedKeys = new Set([
    "schemaVersion",
    "name",
    "title",
    "description",
    "usage",
    "examples",
    "runtime",
    "entrypoint",
  ]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new Error(
      `script manifest contains unsupported fields: ${expectedName}`,
    );
  }
  if (value.schemaVersion !== 1 || value.name !== expectedName) {
    throw new Error(`script manifest is invalid: ${expectedName}`);
  }
  const name = validateScriptName(value.name);
  const title = readMetadataText(value.title, "title", 200, true);
  const description = readMetadataText(value.description, "description", 2000);
  const usage = readMetadataText(value.usage, "usage", 500);
  const runtime = readRuntime(value.runtime);
  const entrypoint = normalizeRelativePath(
    value.entrypoint,
    "script entrypoint",
  );
  const examples = readManifestExamples(value.examples);
  return {
    schemaVersion: 1,
    name,
    title,
    ...(description ? { description } : {}),
    ...(usage ? { usage } : {}),
    ...(examples ? { examples } : {}),
    runtime,
    entrypoint,
  };
}

function readManifestExamples(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) {
    throw new Error(
      "script manifest examples must be a non-empty array of at most 20 strings",
    );
  }
  return value.map((example) =>
    readMetadataText(example, "example", 500, true),
  );
}

async function assertSafeEntrypoint(
  packagePath: string,
  entrypointPath: string,
  name: string,
): Promise<void> {
  const relativePath = relative(packagePath, entrypointPath);
  if (
    !relativePath ||
    relativePath.startsWith("..") ||
    isAbsolute(relativePath)
  ) {
    throw new Error(`script entrypoint escapes its package: ${name}`);
  }

  let current = packagePath;
  for (const segment of relativePath.split(sep)) {
    current = join(current, segment);
    const stats = await readRequiredStats(current, "script entrypoint");
    if (stats.isSymbolicLink()) {
      throw new Error(`script entrypoint contains a symbolic link: ${name}`);
    }
  }
  const stats = await lstat(entrypointPath);
  if (!stats.isFile()) {
    throw new Error(`script entrypoint is not a regular file: ${name}`);
  }
}

function normalizeRelativePath(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a relative path`);
  }
  const normalized = value.trim();
  if (!normalized || isAbsolute(normalized) || normalized.includes("\\")) {
    throw new TypeError(`${label} must be a relative path`);
  }
  const segments = normalized.split("/").filter((segment) => segment !== "");
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    throw new TypeError(`${label} must stay inside the script package`);
  }
  const relativePath = segments.join("/");
  if (relativePath.toLowerCase() === manifestName) {
    throw new TypeError(`${manifestName} is reserved for registry metadata`);
  }
  return relativePath;
}

function validateScriptName(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 64 ||
    !scriptNamePattern.test(value)
  ) {
    throw new TypeError(
      "script name must be a lowercase slug using letters, numbers, and single hyphens",
    );
  }
  return value;
}

function deriveScriptName(sourcePath: string): string {
  const sourceName = basename(sourcePath);
  const stem = extname(sourceName)
    ? sourceName.slice(0, -extname(sourceName).length)
    : sourceName;
  const name = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return validateScriptName(name);
}

function readRuntime(value: unknown): ScriptRuntime {
  if (
    typeof value === "string" &&
    (scriptRuntimes as readonly string[]).includes(value)
  ) {
    return value as ScriptRuntime;
  }
  throw new TypeError(
    `script runtime must be one of: ${scriptRuntimes.join(", ")}`,
  );
}

function readMetadataText(
  value: unknown,
  label: string,
  maximumLength: number,
  required: true,
): string;
function readMetadataText(
  value: unknown,
  label: string,
  maximumLength: number,
): string | undefined;
function readMetadataText(
  value: unknown,
  label: string,
  maximumLength: number,
  required = false,
): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") {
    throw new TypeError(`script ${label} must be text`);
  }
  const normalized = value.trim();
  if (!normalized) {
    if (required) throw new TypeError(`script ${label} must not be empty`);
    return undefined;
  }
  if (normalized.length > maximumLength) {
    throw new TypeError(
      `script ${label} must be at most ${maximumLength} characters`,
    );
  }
  return normalized;
}

function assertSeparateFromRegistry(
  sourcePath: string,
  rootDir: string,
  sourceIsDirectory: boolean,
): void {
  const sourceInsideRegistry = isSameOrInside(rootDir, sourcePath);
  const registryInsideSource =
    sourceIsDirectory && isSameOrInside(sourcePath, rootDir);
  if (sourceInsideRegistry || registryInsideSource) {
    throw new TypeError("script source must be outside the managed registry");
  }
}

function isSameOrInside(parent: string, child: string): boolean {
  const relativePath = relative(parent, child);
  return (
    relativePath === "" ||
    (!relativePath.startsWith("..") && !isAbsolute(relativePath))
  );
}

function assertSupportedSource(stats: Stats): void {
  if (stats.isSymbolicLink()) {
    throw new TypeError("script source must not be a symbolic link");
  }
  if (!stats.isFile() && !stats.isDirectory()) {
    throw new TypeError("script source must be a regular file or directory");
  }
}

function resolveRequiredPath(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new TypeError(`${label} path must not be empty`);
  return resolve(normalized);
}

async function readRequiredStats(path: string, label: string): Promise<Stats> {
  const stats = await readStats(path);
  if (!stats) throw new Error(`${label} was not found: ${path}`);
  return stats;
}

async function ensureRegistryRoot(path: string): Promise<void> {
  const stats = await readStats(path);
  if (!stats) {
    await mkdir(path, { recursive: true, mode: 0o700 });
    return;
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new Error(`script registry is not a safe directory: ${path}`);
  }
}

async function canonicalizeProspectivePath(path: string): Promise<string> {
  let current = resolve(path);
  const missingSegments: string[] = [];

  while (!(await readStats(current))) {
    const parent = dirname(current);
    if (parent === current) return resolve(path);
    missingSegments.unshift(basename(current));
    current = parent;
  }

  return resolve(await realpath(current), ...missingSegments);
}

async function assertExistingRegistryRoot(path: string): Promise<void> {
  const stats = await readStats(path);
  if (!stats) throw new Error(`script registry was not found: ${path}`);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new Error(`script registry is not a safe directory: ${path}`);
  }
}

async function readStats(path: string): Promise<Stats | undefined> {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
