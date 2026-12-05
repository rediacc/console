import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PLAN_LIMIT_TABLE } from "@rediacc/shared/subscription/plan-limit-table";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import {
  planLimitsProvider,
  planLimitsTechnicalSummary,
} from "../../../../../scripts/lib/doc-providers.js";
import { planLimitValue, remarkPlanLimits } from "../remark-plan-limits";

const REPO_ROOT = path.resolve(__dirname, "../../../../..");

function render(markdown: string, language: string): string {
  const tree = unified().use(remarkParse).parse(markdown) as Root;
  const file = { data: { astro: { frontmatter: { language } } } };
  (remarkPlanLimits() as (t: Root, f: typeof file) => void)(tree, file);
  return JSON.stringify(tree);
}

/** The table lines of one committed gen-docs region of a docs page. */
function committedRegionRows(rel: string): string[] {
  const lines = fs.readFileSync(path.join(REPO_ROOT, rel), "utf-8").split("\n");
  const open = lines.findIndex((l) =>
    l.startsWith("<!-- >>> gen-docs: plan-limits"),
  );
  const close = lines.findIndex((l) => l.startsWith("<!-- <<< gen-docs"));
  expect(open).toBeGreaterThanOrEqual(0);
  expect(close).toBeGreaterThan(open);
  return lines
    .slice(open, close)
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Plan"));
}

describe("the plan-limits provider", () => {
  const rows = planLimitsProvider.rows(REPO_ROOT);

  it("renders one row per plan, in the table order", () => {
    expect(rows.map((r) => r.key)).toEqual(Object.keys(PLAN_LIMIT_TABLE));
  });

  it("reads the Business floating-licence range from the table", () => {
    const business = rows.find((r) => r.key === "BUSINESS");
    expect(business?.cells[1]).toBe("1 to 39");
  });

  for (const page of [
    "packages/www/src/content/docs/en/account-management.md",
    "packages/www/src/content/docs/en/subscription-licensing.md",
  ]) {
    it(`equals the committed region of ${path.basename(page)}`, () => {
      const expected = rows.map((r) => `| ${r.cells.join(" | ")} |`);
      expect(committedRegionRows(page)).toEqual(expected);
    });
  }

  it("generates the en.json technicalSummary.values block", () => {
    const en = JSON.parse(
      fs.readFileSync(
        path.join(REPO_ROOT, "packages/www/src/i18n/translations/en.json"),
        "utf-8",
      ),
    );
    const values = en.pages.pricing.technicalSummary.values;
    for (const [plan, cells] of Object.entries(planLimitsTechnicalSummary())) {
      expect(values[plan]).toMatchObject(cells);
    }
  });
});

describe("the provider import under plain node", () => {
  it("resolves the shared table through the resolve hook, as gen-docs runs it", () => {
    const script =
      "const m = await import('./scripts/lib/doc-providers.ts'); console.log(m.planLimitsProvider.rows(process.cwd()).length)";
    const out = execFileSync(
      process.execPath,
      [
        "--import",
        path.join(REPO_ROOT, "scripts/lib/node-ts-resolve.mjs"),
        "--input-type=module",
        "-e",
        script,
      ],
      { cwd: REPO_ROOT, encoding: "utf-8" },
    );
    expect(Number(out.trim())).toBe(Object.keys(PLAN_LIMIT_TABLE).length);
  });

  it("keeps doc-providers.ts on relative imports of the shared table (review 9206c467.1)", () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/lib/doc-providers.ts"),
      "utf-8",
    );
    expect(source).not.toMatch(/from\s+["']@rediacc\/shared/);
  });
});

describe("remarkPlanLimits", () => {
  it("resolves a placeholder to the table number", () => {
    expect(planLimitValue("BUSINESS", "floatingMax")).toBe("39");
    expect(planLimitValue("PROFESSIONAL", "floatingMax")).toBe("5");
    expect(planLimitValue("BUSINESS", "machinesPerLicence")).toBe("1");
  });

  it("fails the build on an unknown plan or field", () => {
    expect(() =>
      render("Up to {{limit:GOLD.floatingMax}} licences.", "en"),
    ).toThrow(/GOLD/);
    expect(() =>
      render("Up to {{limit:BUSINESS.bogus}} licences.", "en"),
    ).toThrow(/bogus/);
  });

  it("prints a null cap as Unlimited, the wording of the generated table", () => {
    expect(planLimitValue("ENTERPRISE", "maxUsers")).toBe("Unlimited");
  });

  // The plugin is locale-independent by design: it never reads the page language, so one table number
  // serves every locale. The de and ja cases below pin that the number survives non-English prose.
  it("renders the same number for every language value", () => {
    const md = "Up to {{limit:BUSINESS.floatingMax}} licences.";
    expect(render(md, "de")).toBe(render(md, "en"));
    expect(render(md, "ja")).toBe(render(md, "en"));
  });

  it("renders the table number in de", () => {
    const out = render(
      "Business verkauft bis zu {{limit:BUSINESS.floatingMax}} Lizenzen.",
      "de",
    );
    expect(out).toContain("bis zu 39 Lizenzen");
    expect(out).not.toContain("{{limit");
  });

  it("renders the table number in ja", () => {
    const out = render(
      "Professional は最大 {{limit:PROFESSIONAL.floatingMax}} ライセンスです。",
      "ja",
    );
    expect(out).toContain("最大 5 ライセンス");
    expect(out).not.toContain("{{limit");
  });

  it("leaves text without a placeholder untouched", () => {
    const out = render("Plain text with 39 in it.", "en");
    expect(out).toContain("Plain text with 39 in it.");
  });
});
