export function sanitizeTerminalText(value: string): string {
  return value.replace(/[\p{Cc}\s]+/gu, " ").trim();
}
