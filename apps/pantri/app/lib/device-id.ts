/**
 * A random id per browser, kept in a cookie so it rides along with every request.
 * Live updates are tagged with the device that made the change, so that device can
 * skip refetching what it already shows while your other devices still refresh.
 */
export const DEVICE_COOKIE = "pantri_device";

const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** The device id from a Cookie header (or `document.cookie`), if there is a valid one. */
export function deviceIdFromCookies(cookies: string | null | undefined): string | null {
  if (!cookies) return null;
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== DEVICE_COOKIE) continue;
    const value = part.slice(index + 1).trim();
    return DEVICE_ID.test(value) ? value : null;
  }
  return null;
}

/**
 * This browser's device id, creating and storing one the first time. A session
 * cookie: it only needs to stay the same while the app is open. Browser only.
 */
export function getOrCreateDeviceId(): string {
  const existing = deviceIdFromCookies(document.cookie);
  if (existing) return existing;
  const id = crypto.randomUUID();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: a plain first-party cookie is all this needs.
  document.cookie = `${DEVICE_COOKIE}=${id}; Path=/; SameSite=Lax${secure}`;
  return id;
}

/** Whether a live update came from this device (so its screen is already up to date). */
export function isOwnChange(actorId: string | null | undefined, deviceId: string | null): boolean {
  return Boolean(actorId && deviceId && actorId === deviceId);
}
