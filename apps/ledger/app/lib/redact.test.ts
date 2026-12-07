import { describe, expect, it } from "vitest";

import { redactError, SafeError } from "~/lib/redact";

describe("redactError", () => {
  it("passes our own safe messages through", () => {
    expect(redactError(new SafeError("Missing column(s): Amount"))).toBe(
      "Missing column(s): Amount",
    );
  });

  it("strips quoted values and amounts from unexpected errors", () => {
    const message = redactError(new Error(`Constraint failed for "Corner Shop" amount £12.34`));
    expect(message).not.toContain("Corner Shop");
    expect(message).not.toContain("12.34");
    expect(message.startsWith("Error:")).toBe(true);
  });
});
