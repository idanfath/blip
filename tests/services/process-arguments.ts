export function argumentAfter(
  args: readonly string[],
  name: string,
  offset = 1,
): string {
  const index = args.indexOf(name);
  const value = args[index + offset];
  if (index < 0 || !value) throw new Error(`missing argument after ${name}`);
  return value;
}

export function lastArgument(args: readonly string[]): string {
  const value = args.at(-1);
  if (!value) throw new Error("missing final process argument");
  return value;
}
