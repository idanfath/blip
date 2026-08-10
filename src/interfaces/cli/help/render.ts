import type { CliCommandSpec, CliOptionSpec } from "./types.ts";

const lineWidth = 88;
const helpOption: CliOptionSpec = {
  flags: ["-h", "--help"],
  description: "Show help for this command",
};

export function renderHelp(command: CliCommandSpec): string {
  const lines = ["Usage:"];

  for (const usage of command.usage) {
    lines.push(`  ${usage}`);
  }

  lines.push("", command.summary);

  if (command.arguments?.length) {
    appendDefinitions(
      lines,
      "Arguments",
      command.arguments.map((argument) => ({
        label:
          argument.required === false
            ? `[${argument.name}]`
            : `<${argument.name}>`,
        details: [argument.description],
      })),
    );
  }

  if (command.subcommands?.length) {
    appendDefinitions(
      lines,
      "Commands",
      command.subcommands.map((subcommand) => ({
        label: subcommand.name,
        details: [subcommand.summary],
      })),
    );
  }

  if (command.topics?.length) {
    appendDefinitions(
      lines,
      "Topics",
      command.topics.map((topic) => ({
        label: topic.name,
        details: [topic.summary],
      })),
    );
  }

  appendDefinitions(
    lines,
    "Options",
    [...(command.options ?? []), helpOption].map((option) => ({
      label: formatOptionLabel(option),
      details: formatOptionDetails(option),
    })),
  );

  if (command.notes?.length) {
    lines.push("", "Notes:");

    for (const note of command.notes) {
      for (const line of wrapText(note, lineWidth - 4)) {
        lines.push(`  ${line}`);
      }
    }
  }

  if (command.examples?.length) {
    lines.push("", "Examples:");

    for (const example of command.examples) {
      lines.push(`  ${example.command}`);

      if (example.description) {
        for (const line of wrapText(example.description, lineWidth - 6)) {
          lines.push(`    ${line}`);
        }
      }
    }
  }

  return `${lines.join("\n")}\n`;
}

function formatOptionLabel(option: CliOptionSpec): string {
  const flags = option.flags.join(", ");
  return option.valueName ? `${flags} <${option.valueName}>` : flags;
}

function formatOptionDetails(option: CliOptionSpec): string[] {
  const details = [option.description];

  if (option.choices?.length) {
    details.push(`Choices: ${option.choices.join(", ")}`);
  }

  if (option.defaultValue !== undefined) {
    details.push(`Default: ${option.defaultValue}`);
  }

  details.push(...(option.notes ?? []));
  return details;
}

function appendDefinitions(
  lines: string[],
  title: string,
  entries: readonly { label: string; details: readonly string[] }[],
): void {
  lines.push("", `${title}:`);

  const labelWidth = Math.min(
    30,
    Math.max(...entries.map((entry) => entry.label.length)),
  );
  const prefixWidth = 2 + labelWidth + 2;
  const detailWidth = Math.max(20, lineWidth - prefixWidth);

  for (const entry of entries) {
    let firstLine = true;

    for (const detail of entry.details) {
      const wrapped = wrapText(detail, detailWidth);

      for (const text of wrapped) {
        const prefix = firstLine
          ? `  ${entry.label.padEnd(labelWidth)}  `
          : " ".repeat(prefixWidth);
        lines.push(`${prefix}${text}`.trimEnd());
        firstLine = false;
      }
    }
  }
}

function wrapText(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return [""];
  }

  const lines: string[] = [];
  let line = words[0] ?? "";

  for (const word of words.slice(1)) {
    if (`${line} ${word}`.length <= width) {
      line = `${line} ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }

  lines.push(line);
  return lines;
}
