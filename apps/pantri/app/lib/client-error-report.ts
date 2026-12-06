/** What a phone sends when something goes wrong in the browser. */
export type ClientErrorReport = {
  kind: string;
  message: string;
  stack?: string;
  componentStack?: string;
  url: string;
  version: string;
  userAgent: string;
  at: string;
};

const LIMITS = {
  kind: 40,
  message: 1_000,
  stack: 4_000,
  componentStack: 3_000,
  url: 500,
  version: 60,
  userAgent: 300,
  at: 40,
} as const;

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/**
 * Keep only the known fields, as short strings, so the log line stays small
 * whatever is posted. Null when there's no message to log.
 */
export function sanitizeClientErrorReport(input: unknown): ClientErrorReport | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const message = text(raw.message, LIMITS.message);
  if (!message) return null;
  const report: ClientErrorReport = {
    kind: text(raw.kind, LIMITS.kind) ?? "unknown",
    message,
    url: text(raw.url, LIMITS.url) ?? "",
    version: text(raw.version, LIMITS.version) ?? "",
    userAgent: text(raw.userAgent, LIMITS.userAgent) ?? "",
    at: text(raw.at, LIMITS.at) ?? "",
  };
  const stack = text(raw.stack, LIMITS.stack);
  if (stack) report.stack = stack;
  const componentStack = text(raw.componentStack, LIMITS.componentStack);
  if (componentStack) report.componentStack = componentStack;
  return report;
}

/** An error-ish value as a message and stack. */
export function describeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: `${error.name}: ${error.message}`, stack: error.stack };
  }
  if (typeof error === "string") return { message: error };
  try {
    return { message: JSON.stringify(error) ?? String(error) };
  } catch {
    return { message: String(error) };
  }
}
