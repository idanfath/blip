import { CliUsageError } from "./errors.ts";

export function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
  flags?: readonly string[],
): string {
  const value = args[index];
  if (
    value === undefined ||
    (flags ? flags.includes(value) : /^--\S*$/.test(value))
  ) {
    throw new CliUsageError(`${option} requires a value`);
  }
  if (!value.trim()) {
    throw new CliUsageError(`${option} must not be empty`);
  }
  return value;
}
