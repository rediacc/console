import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePlanLimits } from "../plan-limit-values.mjs";

const PUBLIC = path.resolve(__dirname, "../../../public");

describe("resolvePlanLimits", () => {
  it("replaces a placeholder with the table value", () => {
    expect(
      resolvePlanLimits("up to {{limit:PROFESSIONAL.floatingMax}} seats"),
    ).toBe("up to 5 seats");
  });

  it("leaves text without a placeholder alone", () => {
    expect(resolvePlanLimits("no placeholder")).toBe("no placeholder");
  });

  it("throws on an unknown plan or field", () => {
    expect(() => resolvePlanLimits("{{limit:NOPE.floatingMax}}")).toThrow(
      /unknown plan/,
    );
    expect(() => resolvePlanLimits("{{limit:FREE.nope}}")).toThrow(
      /unknown field/,
    );
  });
});

describe("committed search indexes", () => {
  const files = fs
    .readdirSync(PUBLIC)
    .filter((f) => /^search-index.*\.json$/.test(f));

  it("finds the index files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s carries no raw {{limit:}} placeholder", (file) => {
    expect(fs.readFileSync(path.join(PUBLIC, file), "utf8")).not.toContain(
      "{{limit:",
    );
  });
});
