export type CliArgumentSpec = {
  name: string;
  description: string;
  required?: boolean;
};

export type CliOptionSpec = {
  flags: readonly string[];
  valueName?: string;
  description: string;
  choices?: readonly string[];
  defaultValue?: string;
  notes?: readonly string[];
};

export type CliExample = {
  command: string;
  description?: string;
};

export type CliCommandSpec = {
  name: string;
  summary: string;
  usage: readonly string[];
  runnable?: boolean;
  arguments?: readonly CliArgumentSpec[];
  options?: readonly CliOptionSpec[];
  subcommands?: readonly CliCommandSpec[];
  topics?: readonly CliCommandSpec[];
  notes?: readonly string[];
  examples?: readonly CliExample[];
};

export type ResolvedCliHelp = {
  command: CliCommandSpec;
  path: string[];
};
