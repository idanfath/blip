import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  defaultRemoveBgConfig,
  RemoveBgProvider,
} from "@src/services/media-processor/index.ts";
import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";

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

describe("RemoveBgProvider", () => {
  test("uploads an image and writes the normalized PNG result", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "portrait.jpg");
    await writeFile(inputPath, "jpeg fixture");
    let requestInput: string | URL | Request | undefined;
    let requestInit: RequestInit | undefined;
    const provider = createProvider(async (input, init) => {
      requestInput = input;
      requestInit = init;
      return new Response(png, {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    });

    const result = await provider.removeBackground({ inputPath });

    expect(result).toMatchObject({
      provider: "removebg",
      operation: "removeBackground",
      inputPath: resolve(inputPath),
      outputPath: resolve(directory, "portrait-rmbg.png"),
      format: "png",
      sizeBytes: png.byteLength,
    });
    expect(String(requestInput)).toBe(defaultRemoveBgConfig.endpoint);
    expect(requestInit?.method).toBe("POST");
    expect(new Headers(requestInit?.headers).get("X-Api-Key")).toBe("secret");
    const form = requestInit?.body as FormData;
    expect(form.get("size")).toBe("auto");
    expect(form.get("format")).toBe("png");
    expect((form.get("image_file") as Blob & { name?: string }).name).toBe(
      "portrait.jpg",
    );
    expect(new Uint8Array(await readFile(result.outputPath))).toEqual(png);
  });

  test("rejects missing configuration and rembg-only models", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "portrait.jpg");
    await writeFile(inputPath, "jpeg fixture");
    const unconfigured = new RemoveBgProvider(defaultRemoveBgConfig);

    await expect(unconfigured.removeBackground({ inputPath })).rejects.toThrow(
      "remove.bg API key is not configured",
    );
    await expect(
      createProvider(async () => new Response(png)).removeBackground({
        inputPath,
        model: "u2net",
      }),
    ).rejects.toThrow("rembg model requires the rembg provider");
  });

  test("maps API and malformed output failures without response bodies", async () => {
    const directory = await createTemporaryDirectory();
    const inputPath = join(directory, "portrait.jpg");
    await writeFile(inputPath, "jpeg fixture");

    await expect(
      createProvider(
        async () => new Response("secret upstream detail", { status: 402 }),
      ).removeBackground({ inputPath }),
    ).rejects.toThrow("remove.bg background removal failed with status 402");
    await expect(
      createProvider(async () => new Response("not png")).removeBackground({
        inputPath,
      }),
    ).rejects.toThrow("remove.bg did not produce a valid PNG image");
  });
});

function createProvider(fetchFn: FetchFunction): RemoveBgProvider {
  return new RemoveBgProvider(
    { ...defaultRemoveBgConfig, apiKey: "secret" },
    { fetch: fetchFn },
  );
}

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-removebg-"));
  temporaryDirectories.push(directory);
  return directory;
}
