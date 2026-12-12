import { afterEach, describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

import { MarkItDownProvider } from "@src/services/parser/index.ts";
import type { ProcessResult } from "@src/shared/process/types.ts";

const directories: string[] = [];
afterEach(async () => {
  for (const path of directories.splice(0))
    await rm(path, { recursive: true, force: true });
});

async function fixture(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-markitdown-"));
  directories.push(directory);
  const path = join(directory, "report.pdf");
  await Bun.write(path, "%PDF-1.7\nfixture\n%%EOF\n");
  return path;
}

function result(overrides: Partial<ProcessResult> = {}): ProcessResult {
  return {
    command: "/usr/bin/markitdown",
    args: [],
    exitCode: 0,
    stdout: "# Report\n\nBody\n",
    stderr: "",
    durationMs: 12,
    timedOut: false,
    ...overrides,
  };
}

describe("MarkItDownProvider", () => {
  test("runs the local executable with one structured file argument", async () => {
    const inputPath = await fixture();
    const calls: unknown[][] = [];
    const provider = new MarkItDownProvider(
      { binary: "markitdown", timeoutMs: 1234 },
      {
        which: () => "/usr/bin/markitdown",
        runProcess: async (command, args, options) => {
          calls.push([command, args, options]);
          return result({ command, args });
        },
      },
    );

    const parsed = await provider.parse({ inputPath });

    expect(calls).toEqual([
      [
        "/usr/bin/markitdown",
        [inputPath],
        expect.objectContaining({ timeoutMs: 1234 }),
      ],
    ]);
    expect(parsed).toMatchObject({
      provider: "markitdown",
      inputPath,
      pages: [],
      markdown: "# Report\n\nBody",
      text: "# Report\n\nBody",
      durationMs: 12,
    });
  });

  test("rejects unsupported controls before spawning", async () => {
    const inputPath = await fixture();
    let calls = 0;
    const provider = new MarkItDownProvider(
      {},
      {
        which: () => "/usr/bin/markitdown",
        runProcess: async () => {
          calls += 1;
          return result();
        },
      },
    );

    await expect(provider.parse({ inputPath, pages: "1" })).rejects.toThrow(
      "does not support page selection",
    );
    await expect(
      provider.parse({ inputPath, extractImages: true }),
    ).rejects.toThrow("does not extract embedded images");
    expect(calls).toBe(0);
  });

  test("maps missing, timed out, failed, and empty executions", async () => {
    const inputPath = await fixture();
    const missing = new MarkItDownProvider({}, { which: () => null });
    await expect(missing.parse({ inputPath })).rejects.toThrow(
      "executable was not found",
    );

    for (const [execution, message] of [
      [result({ timedOut: true, exitCode: 143 }), "timed out"],
      [result({ exitCode: 7 }), "exit code 7"],
      [result({ stdout: " \n" }), "empty Markdown"],
    ] as const) {
      const provider = new MarkItDownProvider(
        {},
        {
          which: () => "/usr/bin/markitdown",
          runProcess: async () => execution,
        },
      );
      await expect(provider.parse({ inputPath })).rejects.toThrow(message);
    }
  });

  test("diagnoses executable availability", async () => {
    const provider = new MarkItDownProvider(
      {},
      {
        which: () => "/usr/bin/markitdown",
        runProcess: async () => result({ stdout: "markitdown 0.1.4\n" }),
      },
    );
    expect(await provider.diagnose()).toMatchObject({
      name: "markitdown",
      ok: true,
      version: "markitdown 0.1.4",
    });
  });
});
