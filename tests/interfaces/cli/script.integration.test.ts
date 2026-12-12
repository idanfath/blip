import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("script CLI integration", () => {
  test("registers and runs a script with argv, cwd, stdin, and exit status", async () => {
    const root = await makeTemporaryDirectory();
    const sourcePath = join(root, "input-check.ts");
    await writeFile(
      sourcePath,
      [
        "const input = (await Bun.stdin.text()).trim();",
        "console.log(JSON.stringify({ args: Bun.argv.slice(2), input, cwd: process.cwd().split('/').at(-1) }));",
        "if (Bun.argv.includes('--fail')) process.exit(7);",
      ].join("\n"),
    );
    const environment = {
      ...Bun.env,
      BLIP_SCRIPT_DIR: join(root, "registry"),
      BLIP_DATABASE_PATH: join(root, "blip.sqlite"),
    };

    const add = Bun.spawn({
      cmd: [
        process.execPath,
        "--no-env-file",
        "run",
        "src/interfaces/cli/index.ts",
        "script",
        "add",
        sourcePath,
        "--name",
        "input-check",
      ],
      cwd: process.cwd(),
      env: environment,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await add.exited).toBe(0);

    const run = Bun.spawn({
      cmd: [
        process.execPath,
        "--no-env-file",
        "run",
        "src/interfaces/cli/index.ts",
        "script",
        "run",
        "input-check",
        "--topic",
        "technology",
      ],
      cwd: process.cwd(),
      env: environment,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    run.stdin.write("piped input\n");
    run.stdin.end();
    expect(await run.exited).toBe(0);
    const output = JSON.parse((await new Response(run.stdout).text()).trim());
    expect(output).toEqual({
      args: ["--topic", "technology"],
      input: "piped input",
      cwd: "input-check",
    });

    const help = Bun.spawn({
      cmd: [
        process.execPath,
        "--no-env-file",
        "run",
        "src/interfaces/cli/index.ts",
        "script",
        "run",
        "input-check",
        "--help",
      ],
      cwd: process.cwd(),
      env: environment,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await help.exited).toBe(0);
    const helpOutput = JSON.parse(
      (await new Response(help.stdout).text()).trim(),
    );
    expect(helpOutput.args).toEqual(["--help"]);

    const failure = Bun.spawn({
      cmd: [
        process.execPath,
        "--no-env-file",
        "run",
        "src/interfaces/cli/index.ts",
        "script",
        "run",
        "input-check",
        "--fail",
      ],
      cwd: process.cwd(),
      env: environment,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await failure.exited).toBe(7);
  });
});

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-script-cli-test-"));
  temporaryDirectories.push(path);
  return path;
}
