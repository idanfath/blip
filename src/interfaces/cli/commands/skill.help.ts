import type { CliCommandSpec } from "../help/types.ts";

const targetOption = {
  flags: ["--target"],
  valueName: "target",
  description: "Select a supported agent skill target",
  choices: ["auto", "agents"],
  defaultValue: "auto",
} as const;

export const skillHelp: CliCommandSpec = {
  name: "skill",
  summary: "Manage optional agent instructions for the Blip CLI",
  usage: ["blip skill <command> [options]"],
  runnable: false,
  subcommands: [
    {
      name: "install",
      summary: "Install the bundled Blip skill into a detected target",
      usage: ["blip skill install [options]"],
      options: [
        targetOption,
        {
          flags: ["--force"],
          description: "Replace an existing unowned or modified skill file",
        },
      ],
      notes: [
        "Requires a user-installed Blip CLI so the skill can be recorded in its ownership manifest.",
        "Automatic mode detects supported home-directory targets and prompts before writing.",
        "No skill is installed automatically with the Blip CLI.",
        "The bundled skill teaches agents to discover and invoke the installed Blip CLI safely.",
      ],
    },
    {
      name: "uninstall",
      summary: "Remove a tracked Blip skill installation",
      usage: ["blip skill uninstall [options]"],
      options: [
        targetOption,
        {
          flags: ["--force"],
          description: "Remove a tracked skill even when its content changed",
        },
      ],
      notes: [
        "Modified skill files are preserved unless --force is supplied.",
        "blip uninstall removes every tracked Blip skill with the user-installed CLI.",
      ],
    },
  ],
};
