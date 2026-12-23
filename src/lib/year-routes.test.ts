import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseYearRoutePathname,
  getYearRoutePrefix,
  buildYearMonthHref,
  buildYearSummaryHref,
  buildYearMovementsHref,
  buildYearWrappedHref,
  buildSettingsHref,
  buildEvolutionHref,
  buildSetupHref,
  buildSetupHrefFromPathname,
} from "./year-routes.ts";

describe("year-routes", () => {
  describe("parseYearRoutePathname", () => {
    it("parses month paths", () => {
      assert.deepEqual(parseYearRoutePathname("/es/2026/4"), { year: 2026, view: "overview", month: 4 });
      assert.deepEqual(parseYearRoutePathname("/2026/12"), { year: 2026, view: "overview", month: 12 });
    });

    it("parses summary paths", () => {
      assert.deepEqual(parseYearRoutePathname("/es/2026/summary"), { year: 2026, view: "summary", month: null });
    });

    it("parses settings paths", () => {
      assert.deepEqual(parseYearRoutePathname("/es/settings"), { year: null, view: "settings", month: null });
    });

    it("parses evolution route as a global year route view", () => {
      assert.deepEqual(parseYearRoutePathname("/evolution"), {
        year: null,
        view: "evolution",
        month: null,
      });
      assert.deepEqual(parseYearRoutePathname("/es/evolution"), {
        year: null,
        view: "evolution",
        month: null,
      });
    });

    it("returns null for unknown paths", () => {
      assert.equal(parseYearRoutePathname("/about"), null);
    });
  });

  describe("getYearRoutePrefix", () => {
    it("extracts prefix from month path", () => {
      assert.equal(getYearRoutePrefix("/es/2026/4", 2026), "/es");
    });

    it("extracts prefix from summary path", () => {
      assert.equal(getYearRoutePrefix("/es/2026/summary", 2026), "/es");
    });

    it("extracts prefix from settings path", () => {
      assert.equal(getYearRoutePrefix("/es/settings", 2026), "/es");
    });

    it("extracts prefix from evolution path", () => {
      assert.equal(getYearRoutePrefix("/es/evolution", 2026), "/es");
    });

    it("returns empty string if no prefix", () => {
      assert.equal(getYearRoutePrefix("/2026/4", 2026), "");
    });
  });

  describe("Href Builders", () => {
    it("buildYearMonthHref", () => {
      assert.equal(buildYearMonthHref("/es", 2026, 4), "/es/2026/4");
      assert.equal(buildYearMonthHref("", 2026, 4), "/2026/4");
      assert.equal(buildYearMonthHref(undefined, 2026, 4), "/2026/4");
    });

    it("buildYearSummaryHref", () => {
      assert.equal(buildYearSummaryHref("/es", 2026), "/es/2026/summary");
      assert.equal(buildYearSummaryHref(undefined, 2026), "/2026/summary");
    });

    it("buildYearWrappedHref", () => {
      assert.equal(buildYearWrappedHref("/es", 2026), "/es/2026/wrapped");
      assert.equal(buildYearWrappedHref(undefined, 2026), "/2026/wrapped");
    });

    it("buildSettingsHref", () => {
      assert.equal(buildSettingsHref("/es"), "/es/settings");
      assert.equal(buildSettingsHref(""), "/settings");
      assert.equal(buildSettingsHref("/es", "general"), "/es/settings");
      assert.equal(buildSettingsHref("/es", "integrations"), "/es/settings?section=integrations");
      assert.equal(buildSettingsHref("", "tags"), "/settings?section=tags");
    });

    it("builds evolution href from route prefix", () => {
      assert.equal(buildEvolutionHref(""), "/evolution");
      assert.equal(buildEvolutionHref("/es"), "/es/evolution");
    });

    it("buildSetupHref", () => {
      assert.equal(buildSetupHref(2027, "/2026/summary"), "/setup/2027?redirect=%2F2026%2Fsummary");
    });
  });

  describe("buildSetupHrefFromPathname", () => {
    it("extracts return path from summary pathname", () => {
      assert.equal(buildSetupHrefFromPathname(2027, "/es/2026/summary", 2026, 4, "summary"), "/setup/2027?redirect=%2F2026%2Fsummary");
    });

    it("extracts return path from month pathname", () => {
      assert.equal(buildSetupHrefFromPathname(2027, "/es/2026/6", 2026, 4, "overview"), "/setup/2027?redirect=%2F2026%2F6");
    });

    it("falls back to view state for unknown paths", () => {
      assert.equal(buildSetupHrefFromPathname(2027, "/es/settings", 2026, 4, "overview"), "/setup/2027?redirect=%2F2026%2F4");
    });

    it("setup return path falls back to current year when launched from evolution", () => {
      assert.equal(
        buildSetupHrefFromPathname(2027, "/es/evolution", 2026, 5, "evolution"),
        "/setup/2027?redirect=%2F2026%2F5"
      );
    });
  });
});


describe("year movements routes", () => {
  it("parses locale and demo prefixes and preserves them in builders", () => {
    for (const prefix of ["", "/es", "/en", "/es/demo", "/demo"]) {
      const href = buildYearMovementsHref(prefix, 2026);
      assert.deepEqual(parseYearRoutePathname(href), { year: 2026, view: "movements", month: null });
      assert.equal(getYearRoutePrefix(href, 2026), prefix);
    }
  });
  it("retains movements as the return destination after year creation", () => {
    assert.equal(buildSetupHrefFromPathname(2027, "/es/2026/movements", 2026, 4, "movements"), "/setup/2027?redirect=%2F2026%2Fmovements");
    assert.equal(buildSetupHrefFromPathname(2027, "/es/settings", 2026, 4, "movements"), "/setup/2027?redirect=%2F2026%2Fmovements");
  });
});
