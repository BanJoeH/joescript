import { describe, expect, it } from "vitest";

import { DEVICE_COOKIE, deviceIdFromCookies, isOwnChange } from "./device-id";

describe("deviceIdFromCookies", () => {
  it("finds the device cookie among others", () => {
    const id = "6f1c2d3e-4b5a-4c6d-8e7f-0123456789ab";
    expect(deviceIdFromCookies(`theme=dark; ${DEVICE_COOKIE}=${id}; other=1`)).toBe(id);
  });

  it("ignores missing, malformed and look-alike cookies", () => {
    expect(deviceIdFromCookies(null)).toBeNull();
    expect(deviceIdFromCookies("")).toBeNull();
    expect(deviceIdFromCookies(`${DEVICE_COOKIE}=short`)).toBeNull();
    expect(deviceIdFromCookies(`${DEVICE_COOKIE}=has spaces in it`)).toBeNull();
    expect(deviceIdFromCookies(`x${DEVICE_COOKIE}=abcdefghij`)).toBeNull();
  });
});

describe("isOwnChange", () => {
  it("is only true for this device's own changes", () => {
    expect(isOwnChange("device-aaaa", "device-aaaa")).toBe(true);
    expect(isOwnChange("device-bbbb", "device-aaaa")).toBe(false);
    expect(isOwnChange(null, "device-aaaa")).toBe(false);
    expect(isOwnChange("device-aaaa", null)).toBe(false);
  });
});
