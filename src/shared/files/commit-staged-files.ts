import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import {
  chmod,
  constants,
  copyFile,
  link,
  lstat,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { dirname, join } from "node:path";

export type StagedFile = { temporaryPath: string; outputPath: string };

export function isFileExistsError(
  error: unknown,
): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

export async function readPathMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
}

async function linkOrCopyExclusive(source: string, destination: string) {
  try {
    await link(source, destination);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (
      !code ||
      !["ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM", "EMLINK"].includes(code)
    )
      throw error;

    // filesystems without hard links still support exclusive creation
    await copyFile(source, destination, constants.COPYFILE_EXCL);
  }
}

async function prepareOverwrite(file: StagedFile, label: string) {
  const existing = await readPathMetadata(file.outputPath);
  if (existing?.isDirectory())
    throw new Error(
      `${label} output target is a directory: ${file.outputPath}`,
    );
  if (existing?.isFile()) {
    await chmod(file.temporaryPath, existing.mode & 0o777);
  } else if (existing && !existing.isSymbolicLink()) {
    throw new Error(
      `${label} output target is not a regular file: ${file.outputPath}`,
    );
  }
  return existing;
}

async function validateStage(path: string) {
  const staged = await lstat(path);
  if (!staged.isFile() || staged.nlink > 1)
    throw new Error("staged output must be a private regular file");
  return staged;
}

export async function commitStagedFile(
  file: StagedFile,
  overwrite: boolean,
  modeFrom?: string,
): Promise<void> {
  await validateStage(file.temporaryPath);
  if (overwrite) {
    await prepareOverwrite(file, "file");
    await rename(file.temporaryPath, file.outputPath);
  } else {
    if (modeFrom)
      await chmod(file.temporaryPath, (await stat(modeFrom)).mode & 0o777);
    await linkOrCopyExclusive(file.temporaryPath, file.outputPath);
  }
}

type PublishedFile = { outputPath: string; staged: Stats; backup?: string };

async function rollback({ outputPath, staged, backup }: PublishedFile) {
  const current = await readPathMetadata(outputPath);
  if (current?.dev !== staged.dev || current.ino !== staged.ino)
    throw new Error("output changed during rollback");
  if (backup) await rename(backup, outputPath);
  else await rm(outputPath);
}

export async function commitStagedFiles(
  files: readonly StagedFile[],
  overwrite: boolean,
  label: string,
): Promise<void> {
  const committed: PublishedFile[] = [];
  try {
    for (const file of files) {
      const { temporaryPath, outputPath } = file;
      const staged = await validateStage(temporaryPath);
      let backup: string | undefined;
      if (overwrite) {
        const existing = await prepareOverwrite(file, label);
        if (existing && committed.length < files.length - 1) {
          backup = join(dirname(outputPath), `.${randomUUID()}.blip-backup`);
          if (existing.isSymbolicLink()) await link(outputPath, backup);
          else await linkOrCopyExclusive(outputPath, backup);
        }
        try {
          await rename(temporaryPath, outputPath);
        } catch (error) {
          if (backup) await rm(backup);
          throw error;
        }
      } else {
        await link(temporaryPath, outputPath);
      }
      committed.push({ outputPath, staged, backup });
    }
  } catch (error) {
    const restored = await Promise.allSettled(committed.map(rollback));
    if (restored.some((result) => result.status === "rejected")) {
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
    committed.map(({ backup }) => backup && rm(backup, { force: true })),
  );
  if (removed.some((result) => result.status === "rejected"))
    throw new Error(`${label} outputs committed but backup cleanup failed`);
}
