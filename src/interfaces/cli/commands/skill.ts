import { createInterface } from "node:readline/promises";

import bundledBlipSkillContent from "../../../../skills/blip/SKILL.md" with {
  type: "text",
};

import {
  detectUserSkillTargets,
  installUserSkill,
  readInstalledUserSkillTargets,
  readUserInstallationManifest,
  skillTargets,
  type SkillTarget,
  uninstallUserSkill,
} from "@src/shared/installation/user-installation.ts";

import { CliUsageError } from "../errors.ts";

export const bundledBlipSkill = bundledBlipSkillContent;

type SkillOptions = {
  target: SkillTarget | "auto";
  force: boolean;
};

export async function runSkill(args: readonly string[]): Promise<number> {
  const operation = args[0];

  if (operation === "install") {
    return runSkillInstall(parseOptions(args.slice(1)));
  }

  if (operation === "uninstall") {
    return runSkillUninstall(parseOptions(args.slice(1)));
  }

  throw new CliUsageError(`unknown skill operation: ${operation}`);
}

async function runSkillInstall(options: SkillOptions): Promise<number> {
  if (!(await readUserInstallationManifest())) {
    throw new Error(
      "Blip user installation was not found; install the user CLI before installing its skill",
    );
  }

  if (bundledBlipSkill === undefined) {
    process.stdout.write("No bundled Blip skill is available yet\n");
    return 0;
  }

  const target = await resolveInstallTarget(options.target);
  const result = await installUserSkill(bundledBlipSkill, target, {
    force: options.force,
  });
  process.stdout.write(`${result.action} ${result.path}\n`);
  return 0;
}

async function runSkillUninstall(options: SkillOptions): Promise<number> {
  const installedTargets = await readInstalledUserSkillTargets();

  if (installedTargets.length === 0) {
    process.stdout.write("No installed Blip skills were found\n");
    return 0;
  }

  const target =
    options.target === "auto"
      ? await promptForTarget(installedTargets, "Remove skill from")
      : options.target;

  if (!installedTargets.includes(target)) {
    process.stdout.write(`No Blip skill is installed for target ${target}\n`);
    return 0;
  }

  const result = await uninstallUserSkill(target, { force: options.force });

  for (const path of result.removedPaths) {
    process.stdout.write(`removed ${path}\n`);
  }

  for (const path of result.preservedPaths) {
    process.stdout.write(`preserved modified skill ${path}\n`);
  }

  return 0;
}

async function resolveInstallTarget(
  requested: SkillTarget | "auto",
): Promise<SkillTarget> {
  const detected = await detectUserSkillTargets();

  if (requested !== "auto") {
    if (!detected.some((target) => target.name === requested)) {
      throw new Error(`supported skill target was not detected: ${requested}`);
    }

    return requested;
  }

  if (detected.length === 0) {
    throw new Error("no supported skill targets were detected");
  }

  process.stdout.write("Detected skill targets:\n\n");
  for (const [index, target] of detected.entries()) {
    process.stdout.write(`${index + 1}. ${target.label}  ${target.path}\n`);
  }
  process.stdout.write("\n");

  return promptForTarget(
    detected.map((target) => target.name),
    "Install into",
  );
}

async function promptForTarget(
  targets: readonly SkillTarget[],
  prompt: string,
): Promise<SkillTarget> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new CliUsageError(
      "--target is required when input is not interactive",
    );
  }

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const answer = (await readline.question(`${prompt} [1]: `)).trim();
    const index = answer === "" ? 0 : Number.parseInt(answer, 10) - 1;
    const target = targets[index];

    if (!target || String(index + 1) !== (answer || "1")) {
      throw new CliUsageError(`invalid skill target selection: ${answer}`);
    }

    return target;
  } finally {
    readline.close();
  }
}

function parseOptions(args: readonly string[]): SkillOptions {
  let target: SkillTarget | "auto" = "auto";
  let force = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === "--force") {
      force = true;
      continue;
    }

    if (argument === "--target") {
      const value = args[index + 1];

      if (!value) {
        throw new CliUsageError("--target requires a value");
      }

      if (value !== "auto" && !skillTargets.includes(value as SkillTarget)) {
        throw new CliUsageError(`unsupported skill target: ${value}`);
      }

      target = value as SkillTarget | "auto";
      index += 1;
      continue;
    }

    throw new CliUsageError(`unknown option: ${argument}`);
  }

  return { target, force };
}
