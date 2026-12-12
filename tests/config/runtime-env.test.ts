import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  getDefaultEnvironmentFilePath,
  readRuntimeEnvironment,
} from "@src/config/runtime-env.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("readRuntimeEnvironment", () => {
  test("loads the XDG config file and lets process values win", async () => {
    const configHome = await createTemporaryDirectory();
    const directory = join(configHome, "blip");
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, ".env"),
      "BLIP_SEARCH_PROVIDER=serper\nBLIP_SERPER_API_KEY=file-key\n",
    );

    const environment = readRuntimeEnvironment({
      XDG_CONFIG_HOME: configHome,
      BLIP_SEARCH_PROVIDER: "exa",
      BLIP_EXA_API_KEY: "process-key",
    });

    expect(environment).toMatchObject({
      BLIP_SEARCH_PROVIDER: "exa",
      BLIP_SERPER_API_KEY: "file-key",
      BLIP_EXA_API_KEY: "process-key",
    });
  });

  test("returns process values when the default file is absent", async () => {
    const configHome = await createTemporaryDirectory();

    expect(
      readRuntimeEnvironment({
        XDG_CONFIG_HOME: configHome,
        BLIP_SEARCH_PROVIDER: "exa",
      }),
    ).toMatchObject({
      XDG_CONFIG_HOME: configHome,
      BLIP_SEARCH_PROVIDER: "exa",
    });
  });

  test("loads the supplied home's config when XDG config is relative", async () => {
    const home = await createTemporaryDirectory();
    const directory = join(home, ".config", "blip");
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, ".env"),
      "BLIP_WEATHER_LOCATION=Makassar\n",
    );

    expect(
      readRuntimeEnvironment({
        HOME: home,
        XDG_CONFIG_HOME: "relative-config",
      }),
    ).toMatchObject({ BLIP_WEATHER_LOCATION: "Makassar" });
  });

  test("loads an explicit environment file", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "custom.env");
    await writeFile(path, "BLIP_WEATHER_LOCATION=Makassar\n");

    expect(readRuntimeEnvironment({ BLIP_ENV_FILE: path })).toMatchObject({
      BLIP_ENV_FILE: path,
      BLIP_WEATHER_LOCATION: "Makassar",
    });
  });

  test("rejects missing and empty explicit environment files", async () => {
    const directory = await createTemporaryDirectory();
    const missing = join(directory, "missing.env");

    expect(() => readRuntimeEnvironment({ BLIP_ENV_FILE: missing })).toThrow(
      `Blip environment file was not found: ${resolve(missing)}`,
    );
    expect(() => readRuntimeEnvironment({ BLIP_ENV_FILE: " " })).toThrow(
      "BLIP_ENV_FILE must not be empty",
    );
  });
});

describe("getDefaultEnvironmentFilePath", () => {
  test("uses XDG_CONFIG_HOME when configured", () => {
    expect(
      getDefaultEnvironmentFilePath({ XDG_CONFIG_HOME: "/tmp/blip-config" }),
    ).toBe("/tmp/blip-config/blip/.env");
  });
});

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-config-"));
  temporaryDirectories.push(directory);
  return directory;
}
