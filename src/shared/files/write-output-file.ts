import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type WriteOutputFileOptions = {
  overwrite?: boolean;
};

export async function writeOutputFile(
  path: string,
  contents: string | Uint8Array,
  options: WriteOutputFileOptions = {},
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, {
    flag: options.overwrite === true ? "w" : "wx",
  });
}

export function isFileExistsError(
  error: unknown,
): error is NodeJS.ErrnoException {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "EEXIST"
  );
}
