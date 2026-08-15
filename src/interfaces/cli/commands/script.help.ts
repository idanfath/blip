import { scriptRuntimes } from "@src/services/script-registry/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

export const scriptHelp: CliCommandSpec = {
  name: "script",
  summary: "Register and run reusable local scripts",
  usage: ["blip script <command> [options]"],
  runnable: false,
  subcommands: [
    {
      name: "add",
      summary: "Copy or move a script package into the registry",
      usage: ["blip script add <file-or-directory> [options]"],
      arguments: [
        {
          name: "file-or-directory",
          description: "Single script file or multi-file package directory",
        },
      ],
      options: [
        {
          flags: ["--name"],
          valueName: "slug",
          description: "Set command name",
        },
        {
          flags: ["--title"],
          valueName: "title",
          description: "Set display title",
        },
        {
          flags: ["--description"],
          valueName: "text",
          description: "Describe what the script does",
        },
        {
          flags: ["--usage"],
          valueName: "usage",
          description: "Document positional arguments and flags",
        },
        {
          flags: ["--example"],
          valueName: "arguments",
          description: "Add a usage example; repeat for several examples",
        },
        {
          flags: ["--entry"],
          valueName: "path",
          description: "Choose a relative entrypoint for a directory",
        },
        {
          flags: ["--runtime"],
          valueName: "runtime",
          description: "Choose the script runtime",
          choices: scriptRuntimes,
        },
        {
          flags: ["--move"],
          description: "Remove source after registration; copy is default",
        },
      ],
      notes: [
        "Runtime is detected from common extensions or Bun, Python, and Bash shebangs.",
        "Directories with several possible entrypoints require --entry.",
        "Registration rejects symlinks and never overwrites an existing name.",
        "--move requires source and registry storage on the same filesystem.",
      ],
    },
    {
      name: "list",
      summary: "List registered scripts without executing them",
      usage: ["blip script list [--json]"],
      options: [{ flags: ["--json"], description: "Print structured JSON" }],
    },
    {
      name: "show",
      summary: "Show script metadata and usage",
      usage: ["blip script show <name> [--json]"],
      arguments: [{ name: "name", description: "Registered script name" }],
      options: [{ flags: ["--json"], description: "Print structured JSON" }],
    },
    {
      name: "path",
      summary: "Print the managed script package path",
      usage: ["blip script path <name>"],
      arguments: [{ name: "name", description: "Registered script name" }],
    },
    {
      name: "run",
      summary: "Run a registered script with normal terminal input and output",
      usage: ["blip script run <name> [arguments...]"],
      arguments: [
        { name: "name", description: "Registered script name" },
        {
          name: "arguments",
          description: "Arguments forwarded unchanged to the script",
          required: false,
        },
      ],
      notes: [
        "Everything after name belongs to the script; an optional first -- is stripped.",
        "stdin, stdout, stderr, working directory, and child exit status behave normally.",
        "Use blip help script run for Blip help; --help after a name reaches the script.",
        "Scripts execute locally with user permissions and inherited environment.",
      ],
    },
    {
      name: "remove",
      summary: "Delete a registered script package",
      usage: ["blip script remove <name>"],
      arguments: [{ name: "name", description: "Registered script name" }],
      notes: ["Original copied source files are not affected."],
    },
  ],
  notes: [
    "Registry data lives under the XDG data directory and survives Blip uninstall.",
    "Run blip help script <command> for command details.",
  ],
};
