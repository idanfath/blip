import { randomUUID } from "node:crypto";
import { link, lstat, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isFileExistsError } from "./write-output-file.ts";

export type StagedFile = { temporaryPath: string; outputPath: string };

export async function readPathMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
}

export async function commitStagedFiles(
  files: readonly StagedFile[],
  overwrite: boolean,
  label: string,
): Promise<void> {
  const backups: StagedFile[] = [];
  const committed: string[] = [];
  try {
    for (const { temporaryPath, outputPath } of files) {
      if (overwrite) {
        const metadata = await readPathMetadata(outputPath);
        if (metadata) {
          if (metadata.isDirectory())
            throw new Error(
              `${label} output target is a directory: ${outputPath}`,
            );
          const backup = join(
            dirname(outputPath),
            `.${randomUUID()}.blip-backup`,
          );
          await rename(outputPath, backup);
          backups.push({ temporaryPath: backup, outputPath });
        }
        await rename(temporaryPath, outputPath);
      } else {
        await link(temporaryPath, outputPath);
      }
      committed.push(outputPath);
    }
  } catch (error) {
    const removed = await Promise.allSettled(
      committed.map((path) => rm(path, { force: true })),
    );
    const restored = await Promise.allSettled(
      backups.map(({ temporaryPath, outputPath }) =>
        rename(temporaryPath, outputPath),
      ),
    );
    if (
      [...removed, ...restored].some((result) => result.status === "rejected")
    ) {
      throw new Error(`${label} commit failed and rollback was incomplete`, {
        cause: error,
      });
    }
    if (isFileExistsError(error))
      throw new Error(
        `${label} output already exists: ${files[committed.length]?.outputPath}`,
      );
    throw error;
  }
  const removed = await Promise.allSettled(
    backups.map(({ temporaryPath }) => rm(temporaryPath, { force: true })),
  );
  if (removed.some((result) => result.status === "rejected"))
    throw new Error(`${label} outputs committed but backup cleanup failed`);
}
