import { lastArgument } from "../process-arguments.ts";
import { afterEach, describe, expect, test } from "bun:test";
import {
  link,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { RembgProvider } from "@src/services/media-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const temporaryDirectories: string[] = [];
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XwM8WQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("RembgProvider", () => {
  test("removes a background to a derived PNG with the upstream default model", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "portrait.jpg");
    await writeFile(inputPath, "jpeg fixture");
    const calls: { command: string; args: readonly string[] }[] = [];
    const provider = createProvider(calls);

    const result = await provider.removeBackground({ inputPath });

    expect(result).toMatchObject({
      provider: "rembg",
      operation: "removeBackground",
      inputPath: resolve(inputPath),
      outputPath: resolve(directory, "portrait-rmbg.png"),
      format: "png",
      sizeBytes: png.byteLength,
      durationMs: 42,
    });
    expect(result.model).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe("/usr/bin/rembg");
    expect(calls[0]?.args[0]).toBe("i");
    expect(calls[0]?.args).not.toContain("-m");
    expect(new Uint8Array(await readFile(result.outputPath))).toEqual(png);
  });

  test("passes an explicit model and output path", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "anime.webp");
    const outputPath = join(directory, "cutout.png");
    await writeFile(inputPath, "webp fixture");
    const calls: { command: string; args: readonly string[] }[] = [];
    const provider = createProvider(calls);

    const result = await provider.removeBackground({
      inputPath,
      outputPath,
      model: "isnet-anime",
    });

    expect(result.model).toBe("isnet-anime");
    expect(result.outputPath).toBe(resolve(outputPath));
    expect(calls[0]?.args.slice(0, 3)).toEqual(["i", "-m", "isnet-anime"]);
  });

  test("refuses accidental overwrite and allows explicit overwrite", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    const outputPath = join(directory, "cutout.png");
    await writeFile(inputPath, "jpeg fixture");
    const alias = join(directory, "alias.png");
    await writeFile(outputPath, "keep", { mode: 0o600 });
    await link(outputPath, alias);
    const provider = createProvider([]);

    await expect(
      provider.removeBackground({ inputPath, outputPath }),
    ).rejects.toThrow("image output file already exists");
    expect(await readFile(outputPath, "utf8")).toBe("keep");

    const result = await provider.removeBackground({
      inputPath,
      outputPath,
      overwrite: true,
    });
    expect(await readFile(alias, "utf8")).toBe("keep");
    expect((await stat(outputPath)).mode & 0o777).toBe(0o600);
    expect(new Uint8Array(await readFile(result.outputPath))).toEqual(png);
  });

  test("replace atomically replaces PNG input", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.png");
    await writeFile(inputPath, "old png", { mode: 0o600 });
    const provider = createProvider([]);

    const result = await provider.removeBackground({
      inputPath,
      replace: true,
    });

    expect(result.outputPath).toBe(resolve(inputPath));
    expect((await stat(inputPath)).mode & 0o777).toBe(0o600);
    expect(new Uint8Array(await readFile(inputPath))).toEqual(png);
  });

  test("replace changes non-PNG input to PNG only after success", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    const outputPath = join(directory, "subject.png");
    await writeFile(inputPath, "jpeg fixture");
    const provider = createProvider([]);

    const result = await provider.removeBackground({
      inputPath,
      replace: true,
    });

    expect(result.outputPath).toBe(resolve(outputPath));
    expect(await exists(inputPath)).toBe(false);
    expect(new Uint8Array(await readFile(outputPath))).toEqual(png);
  });

  test("replace refuses an existing PNG target before processing", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    const outputPath = join(directory, "subject.png");
    await writeFile(inputPath, "jpeg fixture");
    await writeFile(outputPath, "existing png");
    const calls: { command: string; args: readonly string[] }[] = [];
    const provider = createProvider(calls);

    await expect(
      provider.removeBackground({ inputPath, replace: true }),
    ).rejects.toThrow("image output file already exists");
    expect(calls).toHaveLength(0);
    expect(await readFile(inputPath, "utf8")).toBe("jpeg fixture");
    expect(await readFile(outputPath, "utf8")).toBe("existing png");
  });

  test("preserves source when rembg fails", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    await writeFile(inputPath, "jpeg fixture");
    const provider = new RembgProvider(
      {},
      {
        which: () => "/usr/bin/rembg",
        runProcess: async (command, args) => ({
          command,
          args,
          exitCode: 1,
          stdout: "",
          stderr: "failure",
          durationMs: 10,
          timedOut: false,
        }),
      },
    );

    await expect(
      provider.removeBackground({ inputPath, replace: true }),
    ).rejects.toThrow("rembg failed with exit code 1");
    expect(await readFile(inputPath, "utf8")).toBe("jpeg fixture");
    expect(await exists(join(directory, "subject.png"))).toBe(false);
  });

  test("rejects invalid PNG output from rembg", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    await writeFile(inputPath, "jpeg fixture");
    const provider = new RembgProvider(
      {},
      {
        which: () => "/usr/bin/rembg",
        runProcess: async (command, args) => {
          await writeFile(lastArgument(args), "not png");
          return {
            command,
            args,
            exitCode: 0,
            stdout: "",
            stderr: "",
            durationMs: 10,
            timedOut: false,
          };
        },
      },
    );

    await expect(provider.removeBackground({ inputPath })).rejects.toThrow(
      "rembg did not produce a valid PNG image",
    );
    expect(await exists(join(directory, "subject-rmbg.png"))).toBe(false);
  });

  test("rejects invalid requests and missing rembg", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "subject.jpg");
    await writeFile(inputPath, "jpeg fixture");
    const provider = new RembgProvider({}, { which: () => null });

    await expect(provider.removeBackground({ inputPath })).rejects.toThrow(
      "rembg executable was not found",
    );
    expect(await readdir(directory)).toEqual(["subject.jpg"]);
    await expect(
      createProvider([]).removeBackground({
        inputPath,
        outputPath: join(directory, "subject.webp"),
      }),
    ).rejects.toThrow("background removal output path must use .png extension");
    await expect(
      createProvider([]).removeBackground({
        inputPath,
        outputPath: join(directory, "cutout.png"),
        replace: true,
      }),
    ).rejects.toThrow("image output path cannot be combined with replace");
    await expect(
      createProvider([]).removeBackground({
        inputPath,
        overwrite: true,
      }),
    ).rejects.toThrow("image overwrite requires an explicit output path");
  });

  test("diagnoses the external rembg executable", async () => {
    const provider = new RembgProvider(
      {},
      {
        which: () => "/usr/bin/rembg",
        runProcess: async (command, args, options) => {
          expect(options?.timeoutMs).toBe(5000);
          return {
            command,
            args,
            exitCode: 0,
            stdout: "rembg, version 2.0.78\n",
            stderr: "",
            durationMs: 5,
            timedOut: false,
          };
        },
      },
    );

    await expect(provider.diagnose()).resolves.toEqual({
      name: "rembg",
      ok: true,
      configuredBinary: "rembg",
      resolvedPath: "/usr/bin/rembg",
      version: "rembg, version 2.0.78",
    });
  });
});

function createProvider(calls: { command: string; args: readonly string[] }[]) {
  return new RembgProvider(
    {},
    {
      which: () => "/usr/bin/rembg",
      runProcess: async (command, args): Promise<ProcessResult> => {
        calls.push({ command, args });
        const outputPath = lastArgument(args);
        await writeFile(outputPath, png);
        return {
          command,
          args,
          exitCode: 0,
          stdout: "",
          stderr: "",
          durationMs: 42,
          timedOut: false,
        };
      },
    },
  );
}

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-rembg-"));
  temporaryDirectories.push(directory);
  return directory;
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
