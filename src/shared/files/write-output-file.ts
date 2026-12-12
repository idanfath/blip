import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { commitStagedFile } from "./commit-staged-files.ts";

export { isFileExistsError } from "./commit-staged-files.ts";

export type WriteOutputFileOptions = {
  overwrite?: boolean;
  modeFrom?: string;
};

export async function writeOutputFile(
  path: string,
  contents: string | Uint8Array,
  options: WriteOutputFileOptions = {},
): Promise<void> {
  const parent = dirname(path);
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(join(parent, ".blip-output-"));
  try {
    const temporaryPath = join(directory, "output");
    await writeFile(temporaryPath, contents, { flag: "wx" });
    await commitStagedFile(
      { temporaryPath, outputPath: path },
      options.overwrite === true,
      options.modeFrom,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
