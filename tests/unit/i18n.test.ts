import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import { LANGUAGES } from "@/lib/languages";

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");

describe("interface dictionaries", () => {
  for (const { code } of LANGUAGES.filter((l) => l.code !== "en-IN")) {
    const locale = JSON.parse(readFileSync(`lib/i18n/locales/${code}.json`, "utf8")) as Record<string, string>;

    it(`${code} has no keys English does not have`, () => {
      expect(Object.keys(locale).filter((k) => !(k in en))).toEqual([]);
    });
    it(`${code} keeps every {placeholder}`, () => {
      const broken = Object.entries(locale).filter(
        ([key, text]) => placeholders(text) !== placeholders((en as Record<string, string>)[key] ?? ""),
      );
      expect(broken.map(([key]) => key)).toEqual([]);
    });
    it(`${code} covers at least 95% of the interface`, () => {
      expect(Object.keys(locale).length / Object.keys(en).length).toBeGreaterThanOrEqual(0.95);
    });
  }

  it("fills in the blanks", () => {
    expect(translate("en-IN", "play.title", { date: "27 December" })).toBe("Show of 27 December");
    expect(translate("hi-IN", "play.remake", { n: 2 })).toContain("2");
  });
  it("falls back to English for a language or line it does not have", () => {
    expect(translate("xx-XX", "rec.record")).toBe("Record");
  });
});
