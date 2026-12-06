import { describe, expect, it } from "vitest";

import { isImportableLink } from "./importable-link";

describe("isImportableLink", () => {
  it("accepts web addresses", () => {
    expect(isImportableLink("https://www.bbcgoodfood.com/recipes/chilli")).toBe(true);
    expect(isImportableLink("  http://example.com/pie  ")).toBe(true);
  });

  it("ignores partial or non-web text", () => {
    expect(isImportableLink("")).toBe(false);
    expect(isImportableLink("https://")).toBe(false);
    expect(isImportableLink("https://localhost")).toBe(false);
    expect(isImportableLink("example.com/pie")).toBe(false);
    expect(isImportableLink("ftp://example.com/pie")).toBe(false);
    expect(isImportableLink("https://example.com/a pie")).toBe(false);
  });
});
