import { describe, expect, it } from "vitest";

import { parseRuleForm } from "~/services/rule-form";

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) data.append(key, item);
  }
  return data;
}

describe("parseRuleForm", () => {
  it("parses a valid rule, trimming and de-duplicating categories", () => {
    const result = parseRuleForm(
      form({
        kind: "group",
        name: "  Takeaways ",
        enabled: "on",
        categories: ["Eating out", " Eating out", ""],
        pattern: "Deliveroo|Just Eat",
        excludePattern: "",
        caseInsensitive: "on",
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "group",
        name: "Takeaways",
        enabled: true,
        categories: ["Eating out"],
        pattern: "Deliveroo|Just Eat",
        excludePattern: null,
        caseInsensitive: true,
        monthlyTargetPence: null,
      },
    });
  });

  it("needs a name, a known kind and something to match", () => {
    const result = parseRuleForm(form({ kind: "nope", name: "" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.kind).toBeDefined();
    expect(result.errors.name).toBeDefined();
    expect(result.errors.form).toMatch(/category or enter a payee pattern/);
    expect(result.value.enabled).toBe(false);
  });

  it("rejects unsafe or invalid patterns", () => {
    const result = parseRuleForm(
      form({ kind: "watch", name: "Bad", pattern: "(a+)+", excludePattern: "(oops" }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.pattern).toMatch(/Nested repeats/);
    expect(result.errors.excludePattern).toMatch(/not a valid/);
    expect(result.errors.form).toBeUndefined();
  });

  it("caps name length and category count", () => {
    const result = parseRuleForm(
      form({
        kind: "group",
        name: "x".repeat(61),
        categories: Array.from({ length: 31 }, (_, i) => `Category ${i}`),
      }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.name).toMatch(/under 60/);
    expect(result.errors.categories).toMatch(/at most 30/);
  });

  it("parses monthly targets for groups and the watch list only", () => {
    const base = { name: "Takeaway", pattern: "Deliveroo" };
    const target = (kind: string, monthlyTarget: string) =>
      parseRuleForm(form({ ...base, kind, monthlyTarget }));
    expect(target("group", "£1,200.50")).toMatchObject({
      ok: true,
      value: { monthlyTargetPence: 120050 },
    });
    expect(target("watch", "85")).toMatchObject({ ok: true, value: { monthlyTargetPence: 8500 } });
    expect(target("group", "")).toMatchObject({ ok: true, value: { monthlyTargetPence: null } });
    // Commitments ignore the field.
    expect(target("commitment", "50")).toMatchObject({
      ok: true,
      value: { monthlyTargetPence: null },
    });
    for (const bad of ["abc", "0", "-5", "1.234"]) {
      const result = target("group", bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.monthlyTargetPence).toBeDefined();
    }
  });

  it("drops line breaks pasted into a pattern", () => {
    const result = parseRuleForm(
      form({
        kind: "group",
        name: "Car",
        pattern: "Shell|\r\nRingGo|\nHalfords\n",
        excludePattern: "\n",
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      value: { pattern: "Shell|RingGo|Halfords", excludePattern: null },
    });
  });
});
