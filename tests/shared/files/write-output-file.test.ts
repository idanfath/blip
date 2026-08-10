import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

  test("overwrites only when requested", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "result.json");

    await writeOutputFile(path, "first");
    await writeOutputFile(path, "second", { overwrite: true });

    expect(await readFile(path, "utf8")).toBe("second");
  });
});

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-output-"));
  temporaryDirectories.push(directory);
  return directory;
}
