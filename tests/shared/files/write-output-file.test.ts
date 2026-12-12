import { afterEach, describe, expect, test } from "bun:test";
import { renameSync } from "node:fs";
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { commitStagedFiles } from "@src/shared/files/commit-staged-files.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("writeOutputFile", () => {
  test("creates parent directories and preserves existing files by default", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "nested", "result.json");

    await writeOutputFile(path, "first");
    expect(await readFile(path, "utf8")).toBe("first");

    try {
      await writeOutputFile(path, "second");
      throw new Error("expected write to fail");
    } catch (error) {
      expect(isFileExistsError(error)).toBe(true);
    }

    expect(await readFile(path, "utf8")).toBe("first");
  });

  test("replaces one directory entry and preserves its permissions", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "result.json");
    const alias = join(directory, "alias");

    await writeOutputFile(path, "first");
    await chmod(path, 0o600);
    await link(path, alias);
    await writeOutputFile(path, "second", { overwrite: true });

    expect(await readFile(path, "utf8")).toBe("second");
    expect(await readFile(alias, "utf8")).toBe("first");
    expect((await lstat(path)).mode & 0o777).toBe(0o600);
    expect((await readdir(directory)).sort()).toEqual(["alias", "result.json"]);
  });

  test("an output symlink collides by default and overwrite leaves its referent alone", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "result");
    const target = join(directory, "target");
    await symlink(target, path);
    await expect(writeOutputFile(path, "new")).rejects.toMatchObject({
      code: "EEXIST",
    });
    await writeFile(target, "old");
    await writeOutputFile(path, "new", { overwrite: true });
    expect((await lstat(path)).isFile()).toBe(true);
    expect(await readFile(target, "utf8")).toBe("old");
  });

  test("concurrent exclusive writes publish one complete file and clean up", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "result");
    const contents = ["a", "b", "c"].map((s) => s.repeat(65536));
    const results = await Promise.allSettled(
      contents.map((value) => writeOutputFile(path, value)),
    );
    const winner = results.findIndex((result) => result.status === "fulfilled");
    expect(contents[winner]).toBe(await readFile(path, "utf8"));
    for (const [index, result] of results.entries()) {
      if (index !== winner)
        expect(result).toMatchObject({
          status: "rejected",
          reason: { code: "EEXIST" },
        });
    }
    expect(await readdir(directory)).toEqual(["result"]);
  });

  test("cleans up failed overwrites without removing a destination directory", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "existing");
    await mkdir(path);
    await expect(
      writeOutputFile(path, "new", { overwrite: true }),
    ).rejects.toThrow("directory");
    expect(await readdir(directory)).toEqual(["existing"]);
    expect((await lstat(path)).isDirectory()).toBe(true);
  });
});

describe("commitStagedFiles", () => {
  test("rolls back new and replaced outputs when a later stage is missing", async () => {
    const directory = await createTemporaryDirectory();
    const files = ["existing", "created", "missing"].map((name) => ({
      temporaryPath: join(directory, `${name}.tmp`),
      outputPath: join(directory, name),
    }));
    const path = join(directory, "existing");
    await writeFile(path, "old", { mode: 0o600 });
    await writeFile(join(directory, "existing.tmp"), "new");
    await writeFile(join(directory, "created.tmp"), "new");
    await expect(commitStagedFiles(files, true, "test")).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await readdir(directory)).toEqual(["existing"]);
    expect(await readFile(path, "utf8")).toBe("old");
    expect((await lstat(path)).mode & 0o777).toBe(0o600);
  });

  test("keeps a concurrent replacement and the recovery backup if rollback is unsafe", async () => {
    const directory = await createTemporaryDirectory();
    const outputPath = join(directory, "result");
    const temporaryPath = join(directory, "stage");
    const concurrent = join(directory, "concurrent");
    await writeFile(outputPath, "old");
    await writeFile(temporaryPath, "new");
    await writeFile(concurrent, "other");
    const files = [
      { temporaryPath, outputPath },
      {
        get temporaryPath() {
          renameSync(concurrent, outputPath);
          return join(directory, "missing");
        },
        outputPath: join(directory, "second"),
      },
    ];
    await expect(commitStagedFiles(files, true, "test")).rejects.toThrow(
      "rollback was incomplete",
    );
    expect(await readFile(outputPath, "utf8")).toBe("other");
    const backup = (await readdir(directory)).find((name) =>
      name.endsWith(".blip-backup"),
    );
    if (!backup) throw new Error("missing backup");
    expect(await readFile(join(directory, backup), "utf8")).toBe("old");
  });
});

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-output-"));
  temporaryDirectories.push(directory);
  return directory;
}
