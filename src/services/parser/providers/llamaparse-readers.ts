export function readRecord(
  value: Record<string, unknown>,
  key: string,
  label: string,
): Record<string, unknown> {
  const candidate = value[key];

  if (!isRecord(candidate)) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate;
}

export function readRequiredString(
  value: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const candidate = readOptionalString(value[key]);

  if (!candidate) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate;
}

export function readOptionalString(
  value: unknown,
  allowEmpty = false,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.trim();
  return normalized || (allowEmpty ? "" : undefined);
}

export function readPositiveInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) > 0
    ? (value as number)
    : undefined;
}

export function readNonNegativeInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
}

export function readFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function readPositiveNumber(value: unknown): number | undefined {
  const number = readFiniteNumber(value);
  return number !== undefined && number > 0 ? number : undefined;
}

export function readUnitNumber(value: unknown): number | undefined {
  const number = readFiniteNumber(value);
  return number !== undefined && number >= 0 && number <= 1
    ? number
    : undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
