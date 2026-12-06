import { describe, expect, it } from "vitest";

import { describeError, sanitizeClientErrorReport } from "./client-error-report";

describe("sanitizeClientErrorReport", () => {
  it("keeps known fields and drops the rest", () => {
    const report = sanitizeClientErrorReport({
      kind: "react-uncaught",
      message: "TypeError: x is undefined",
      stack: "at a",
      url: "/p/shopping/sorted",
      version: "abc123",
      userAgent: "Android",
      at: "2026-12-06T18:00:00Z",
      extra: "ignored",
    });
    expect(report).toEqual({
      kind: "react-uncaught",
      message: "TypeError: x is undefined",
      stack: "at a",
      url: "/p/shopping/sorted",
      version: "abc123",
      userAgent: "Android",
      at: "2026-12-06T18:00:00Z",
    });
  });

  it("cuts long values short", () => {
    const report = sanitizeClientErrorReport({
      message: "x".repeat(5000),
      stack: "y".repeat(9000),
    });
    expect(report?.message.length).toBe(1001);
    expect(report?.stack?.length).toBe(4001);
    expect(report?.kind).toBe("unknown");
  });

  it("needs a message", () => {
    expect(sanitizeClientErrorReport({ kind: "x" })).toBeNull();
    expect(sanitizeClientErrorReport({ message: 42 })).toBeNull();
    expect(sanitizeClientErrorReport(null)).toBeNull();
    expect(sanitizeClientErrorReport("boom")).toBeNull();
  });
});

describe("describeError", () => {
  it("reads errors, strings and other values", () => {
    const error = new TypeError("bad");
    expect(describeError(error)).toEqual({ message: "TypeError: bad", stack: error.stack });
    expect(describeError("plain")).toEqual({ message: "plain" });
    expect(describeError({ code: 1 })).toEqual({ message: '{"code":1}' });
  });
});
