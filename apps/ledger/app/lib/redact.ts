/**
 * Error text that is safe to store and show: no payees, descriptions or
 * amounts. Errors we raise ourselves are written to be safe; anything else has
 * quoted fragments removed and is truncated.
 */
export class SafeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeError";
  }
}

const SAFE_ERROR_NAMES = new Set(["SafeError", "SheetFormatError", "GoogleApiError"]);
const MAX_LENGTH = 300;

export function redactError(error: unknown): string {
  if (error instanceof Error && SAFE_ERROR_NAMES.has(error.name)) {
    return error.message.slice(0, MAX_LENGTH);
  }
  const name = error instanceof Error ? error.name : "Error";
  const message = error instanceof Error ? error.message : String(error);
  const scrubbed = message
    .replace(/(["'`])(?:(?!\1).)*\1/g, "…")
    .replace(/[£$€]\s?-?\d[\d,]*(\.\d+)?/g, "…")
    .replace(/\s+/g, " ")
    .trim();
  return `${name}: ${scrubbed}`.slice(0, MAX_LENGTH);
}
