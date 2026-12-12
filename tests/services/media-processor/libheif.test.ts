import { argumentAfter, lastArgument } from "../process-arguments.ts";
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
import { dirname, extname, join } from "node:path";

import { LibheifHeicProvider } from "@src/services/media-processor/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1);
const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 255, 217);
const heic = Uint8Array.of(
  0,
  0,
  0,
  24,
  102,
  116,
  121,
  112,
  104,
  101,
  105,
  99,
  0,
  0,
  0,
  0,
  109,
  105,
  102,
  49,
  104,
  101,
  105,
  99,
);
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("LibheifHeicProvider", () => {
  test("encodes JPEG and PNG inputs to HEIC", async () => {
    const directory = await createTemporaryDirectory();
    const jpegPath = join(directory, "photo.jpg");
    const pngPath = join(directory, "art.png");
    await writeFile(jpegPath, jpeg);
    await writeFile(pngPath, png);
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const jpegResult = await provider.convert({
      inputPath: jpegPath,
      format: "heic",
      quality: 72,
    });
    const pngResult = await provider.convert({
      inputPath: pngPath,
      format: "heic",
    });

    expect(jpegResult).toMatchObject({
      provider: "libheif",
      operation: "convert",
      outputPath: join(directory, "photo.heic"),
      format: "heic",
      sizeBytes: heic.byteLength,
      durationMs: 42,
    });
    expect(pngResult.outputPath).toBe(join(directory, "art.heic"));
    expect(calls[0]?.command).toBe("/usr/bin/heif-enc");
    expect(calls[0]?.args.slice(0, 5)).toEqual([
      "--hevc",
      "-q",
      "72",
      "-o",
      expect.stringContaining("output.heic"),
    ]);
    if (!calls[1]) throw new Error("missing second conversion");
    expect(calls[1].args).not.toContain("-q");
    expect(new Uint8Array(await readFile(jpegResult.outputPath))).toEqual(heic);
  });

  test("decodes HEIC to JPEG or PNG with explicit quality semantics", async () => {
    const directory = await createTemporaryDirectory();
    const jpegInput = join(directory, "camera.heic");
    const pngInput = join(directory, "transparent.heic");
    await writeFile(jpegInput, heic);
    await writeFile(pngInput, heic);
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    const jpegResult = await provider.convert({
      inputPath: jpegInput,
      format: "jpeg",
      quality: 81,
    });
    const pngResult = await provider.convert({
      inputPath: pngInput,
      format: "png",
    });

    expect(jpegResult.outputPath).toBe(join(directory, "camera.jpg"));
    expect(pngResult.outputPath).toBe(join(directory, "transparent.png"));
    expect(calls[0]?.command).toBe("/usr/bin/heif-dec");
    expect(calls[0]?.args.slice(0, 4)).toEqual([
      "--quiet",
      "-q",
      "81",
      jpegInput,
    ]);
    if (!calls[1]) throw new Error("missing second conversion");
    expect(calls[1].args).not.toContain("-q");
    await expect(
      provider.convert({ inputPath: pngInput, format: "png", quality: 80 }),
    ).rejects.toThrow("quality is not supported for HEIC to PNG");
    expect(calls).toHaveLength(2);
  });

  test("preserves collision and replace safety", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "replace.jpg");
    const outputPath = join(directory, "replace.heic");
    await writeFile(inputPath, jpeg, { mode: 0o600 });
    await writeFile(outputPath, "existing");
    const calls: ProcessCall[] = [];
    const provider = createProvider(calls);

    await expect(
      provider.convert({ inputPath, format: "heic", replace: true }),
    ).rejects.toThrow("image output file already exists");
    expect(calls).toHaveLength(0);
    expect(new Uint8Array(await readFile(inputPath))).toEqual(jpeg);

    await rm(outputPath);
    const result = await provider.convert({
      inputPath,
      format: "heic",
      replace: true,
    });

    expect(result.outputPath).toBe(outputPath);
    expect((await stat(outputPath)).mode & 0o777).toBe(0o600);
    await expect(stat(inputPath)).rejects.toThrow();
    expect(new Uint8Array(await readFile(outputPath))).toEqual(heic);
  });

  test("stages beside the output and replaces only the requested name", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "source.heic");
    const outputPath = join(directory, "out.png");
    const alias = join(directory, "alias.png");
    await writeFile(inputPath, heic);
    await writeFile(outputPath, "old", { mode: 0o600 });
    await link(outputPath, alias);
    const calls: ProcessCall[] = [];
    await createProvider(calls).convert({
      inputPath,
      outputPath,
      format: "png",
      overwrite: true,
    });
    const stage = lastArgument(calls[0]?.args ?? []);
    expect(dirname(dirname(stage))).toBe(directory);
    expect(await readFile(alias, "utf8")).toBe("old");
    expect((await stat(outputPath)).mode & 0o777).toBe(0o600);
    expect(new Uint8Array(await readFile(outputPath))).toEqual(png);
    expect(await exists(dirname(stage))).toBe(false);
  });

  test("a late collision preserves both the source and the competing output", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "photo.heic");
    const outputPath = join(directory, "photo.png");
    await writeFile(inputPath, heic);
    const provider = new LibheifHeicProvider(
      {},
      {
        which: () => "/usr/bin/heif-dec",
        runProcess: async (command, args) => {
          await writeFile(lastArgument(args), png);
          await writeFile(outputPath, "other");
          return processResult(command, args);
        },
      },
    );
    await expect(
      provider.convert({ inputPath, format: "png", replace: true }),
    ).rejects.toThrow("image output file already exists");
    expect(new Uint8Array(await readFile(inputPath))).toEqual(heic);
    expect(await readFile(outputPath, "utf8")).toBe("other");
    expect((await readdir(directory)).sort()).toEqual([
      "photo.heic",
      "photo.png",
    ]);
  });

  test("rejects failed, malformed, and multiple outputs without source loss", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "multi.heic");
    await writeFile(inputPath, heic);
    const multiple = new LibheifHeicProvider(
      {},
      {
        which: () => "/usr/bin/heif-dec",
        runProcess: async (command, args) => {
          const requested = lastArgument(args);
          const extension = extname(requested);
          const base = requested.slice(0, -extension.length);
          await writeFile(`${base}-1${extension}`, png);
          await writeFile(`${base}-2${extension}`, png);
          return processResult(command, args);
        },
      },
    );

    await expect(
      multiple.convert({ inputPath, format: "png", replace: true }),
    ).rejects.toThrow("produced multiple images");
    expect(new Uint8Array(await readFile(inputPath))).toEqual(heic);
    expect(await exists(join(directory, "multi.png"))).toBe(false);

    const failed = new LibheifHeicProvider(
      {},
      {
        which: () => "/usr/bin/heif-dec",
        runProcess: async (command, args) => ({
          ...processResult(command, args),
          exitCode: 1,
        }),
      },
    );
    await expect(
      failed.convert({ inputPath, format: "jpeg", replace: true }),
    ).rejects.toThrow("libheif decoder failed with exit code 1");
    expect(new Uint8Array(await readFile(inputPath))).toEqual(heic);

    const invalidPath = join(directory, "invalid.jpg");
    await writeFile(invalidPath, "not jpeg");
    await expect(
      createProvider([]).convert({ inputPath: invalidPath, format: "heic" }),
    ).rejects.toThrow("image input is not a valid JPEG image");
  });

  test("uses configured binaries and diagnoses codec availability", async () => {
    const calls: ProcessCall[] = [];
    const provider = new LibheifHeicProvider(
      {
        decoderBinary: "custom-decoder",
        encoderBinary: "custom-encoder",
        timeoutMs: 9000,
      },
      {
        which: (binary) => `/tools/${binary}`,
        runProcess: async (command, args, options) => {
          calls.push({ command, args, options });

          if (args[0] === "--version") {
            return processResult(command, args, "1.23.1\n");
          }

          const capability =
            args[0] === "--list-decoders"
              ? "HEIC decoders:\n- libde265\n"
              : "HEIC encoders:\n- x265\n";
          return processResult(command, args, capability);
        },
      },
    );

    await expect(provider.diagnose()).resolves.toEqual([
      {
        name: "libheif-decoder",
        ok: true,
        configuredBinary: "custom-decoder",
        resolvedPath: "/tools/custom-decoder",
        version: "1.23.1",
      },
      {
        name: "libheif-encoder",
        ok: true,
        configuredBinary: "custom-encoder",
        resolvedPath: "/tools/custom-encoder",
        version: "1.23.1",
      },
    ]);
    expect(calls.every(({ options }) => options?.timeoutMs === 5000)).toBe(
      true,
    );

    const missingEncoder = new LibheifHeicProvider(
      {},
      {
        which: (binary) => (binary === "heif-enc" ? null : "/usr/bin/heif-dec"),
        runProcess: async (command, args) =>
          args[0] === "--version"
            ? processResult(command, args, "1.23.1\n")
            : processResult(command, args, "HEIC decoders:\n- libde265\n"),
      },
    );
    const diagnostics = await missingEncoder.diagnose();
    expect(diagnostics[1]).toMatchObject({
      name: "libheif-encoder",
      ok: false,
      error: "executable not found: heif-enc",
    });

    const missingCodec = new LibheifHeicProvider(
      {},
      {
        which: (binary) => `/usr/bin/${binary}`,
        runProcess: async (command, args) =>
          args[0] === "--version"
            ? processResult(command, args, "1.23.1\n")
            : processResult(
                command,
                args,
                args[0] === "--list-decoders"
                  ? "HEIC decoders:\n- libde265\n"
                  : "HEIC encoders:\n",
              ),
      },
    );
    expect((await missingCodec.diagnose())[1]).toMatchObject({
      ok: false,
      error: "no HEIC encoder is available",
    });
  });
});

type ProcessCall = {
  command: string;
  args: readonly string[];
  options?: { timeoutMs?: number };
};

function createProvider(calls: ProcessCall[]): LibheifHeicProvider {
  return new LibheifHeicProvider(
    {},
    {
      which: (binary) => `/usr/bin/${binary}`,
      runProcess: async (command, args, options) => {
        calls.push({ command, args, options });
        const outputPath = command.endsWith("heif-enc")
          ? argumentAfter(args, "-o")
          : lastArgument(args);
        const contents = command.endsWith("heif-enc")
          ? heic
          : extname(outputPath).toLowerCase() === ".png"
            ? png
            : jpeg;
        await writeFile(outputPath, contents);
        return processResult(command, args);
      },
    },
  );
}

function processResult(
  command: string,
  args: readonly string[],
  stdout = "",
): ProcessResult {
  return {
    command,
    args,
    exitCode: 0,
    stdout,
    stderr: "",
    durationMs: 42,
    timedOut: false,
  };
}

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-libheif-test-"));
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
