import { describe, expect, it } from "vitest";

import {
  buildShareOgHtml,
  escapeHtml,
  truncateOgDescription,
  truncateOgTitle,
} from "./recipe-share-og";

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml(`a <b> & "c" 'd'`)).toBe("a &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;");
  });
});

describe("truncateOgTitle", () => {
  it("leaves short titles alone", () => {
    expect(truncateOgTitle("chili mac")).toBe("chili mac");
  });

  it("truncates long titles with an ellipsis", () => {
    const long = "a".repeat(60);
    expect(truncateOgTitle(long, 20)).toBe(`${"a".repeat(19)}…`);
  });
});

describe("truncateOgDescription", () => {
  it("collapses whitespace and truncates long blurbs", () => {
    expect(truncateOgDescription("  cozy\nweeknight  bowl  ", 14)).toBe("cozy weeknigh…");
  });
});

describe("buildShareOgHtml", () => {
  it("includes host, title, CTA, and escapes the recipe name", () => {
    const html = buildShareOgHtml({
      host: "pantri-dev.joescript.io",
      recipeName: 'chili <mac> & "beans"',
    });

    expect(html).toContain("pantri-dev.joescript.io");
    expect(html).toContain("Chili &lt;mac&gt; &amp; &quot;beans&quot;");
    expect(html).toContain("See recipe");
    expect(html).toContain("data:image/svg+xml");
    expect(html).not.toContain("<mac>");
  });

  it("includes a truncated description when provided", () => {
    const html = buildShareOgHtml({
      host: "pantri-dev.joescript.io",
      recipeName: "chili mac",
      description: 'Weeknight <comfort> & "cheese"',
    });

    expect(html).toContain("Weeknight &lt;comfort&gt; &amp; &quot;cheese&quot;");
    expect(html).not.toContain("<comfort>");
  });

  it("puts the dish photo down the left when there is one", () => {
    const photoSrc = "data:image/jpeg;base64,AAAA";
    const html = buildShareOgHtml({
      host: "pantri-dev.joescript.io",
      recipeName: "chili mac",
      photoSrc,
    });

    expect(html).toContain(`<img src="${photoSrc}" width="540" height="630"`);
    expect(html).toContain("See recipe");
    expect(html).not.toContain("rotate(-6deg)");
  });

  it("shows the Pantri tile without a photo", () => {
    const html = buildShareOgHtml({ host: "pantri.app", recipeName: "chili mac" });
    expect(html).toContain("rotate(-6deg)");
  });
});
