export function trimNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function readNonEmptyString(
  value: object,
  key: string,
): string | undefined {
  return key in value
    ? trimNonEmptyString((value as Record<string, unknown>)[key])
    : undefined;
}
