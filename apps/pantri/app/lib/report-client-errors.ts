import { describeError } from "~/lib/client-error-report";

const ENDPOINT = "/api/client-errors";
/** Enough to see what went wrong without flooding the logs from one page. */
const MAX_REPORTS_PER_PAGE = 20;

let sent = 0;
const seen = new Set<string>();

/**
 * Send a browser error to the Worker's logs. Uses sendBeacon so the report still
 * goes if the page is being torn down. Never throws.
 */
export function reportClientError(kind: string, error: unknown, componentStack?: string) {
  try {
    if (typeof window === "undefined") return;
    const { message, stack } = describeError(error);
    const key = `${kind}:${message}`;
    if (seen.has(key) || sent >= MAX_REPORTS_PER_PAGE) return;
    seen.add(key);
    sent += 1;

    const body = JSON.stringify({
      kind,
      message,
      stack,
      componentStack,
      url: window.location.pathname + window.location.search,
      version: import.meta.env.PANTRI_GIT_SHA ?? "",
      userAgent: navigator.userAgent,
      at: new Date().toISOString(),
    });
    const blob = new Blob([body], { type: "application/json" });
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(ENDPOINT, blob)) {
      return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting must never cause an error of its own.
  }
}

/** Report uncaught errors and unhandled promise rejections. Call once. */
export function installClientErrorReporting() {
  window.addEventListener("error", (event) => {
    reportClientError("window-error", event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    reportClientError("unhandled-rejection", event.reason);
  });
}
